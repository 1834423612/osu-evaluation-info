"""Group exercised controls and outstanding reasons without counting repeated states twice."""
import argparse
from collections import Counter, defaultdict
import csv
import html
import json
import re
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("controls", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--recovery", type=Path)
parser.add_argument("--return-links", type=Path)
parser.add_argument("--masked", type=Path)
parser.add_argument("--inputs", type=Path)
parser.add_argument("--catalog-recovery", type=Path)
parser.add_argument("--release-notice", type=Path)
args = parser.parse_args()
args.output.mkdir()
read = lambda p: json.loads(p.read_text())
overrides = set()
if args.recovery:
    for test in read(args.recovery / "results.json"):
        if not test.get("error") and test["checks"]:
            label = "Saved items" if test["action"].startswith("share") else test["action"]
            overrides.add((test["revision"], test["name"], test["width"], label))
if args.return_links:
    for f in args.return_links.glob("*/coverage.json"):
        job = read(f)
        for action in job["actions"]:
            if action["status"] == "observed change":
                overrides.add((job["revision"], job["name"], job["width"], json.loads(action["key"])[2]))
masked = set()
if args.masked:
    for test in read(args.masked / "results.json"):
        if not test.get("error"):
            masked.update((test["revision"],test["name"],test["width"],label) for label in test.get("maskedLabels",[]))
def completed(folder):
    if not folder:
        return []
    return [row for row in read(folder / "results.json") if row.get("checks") and not row.get("error")]

def catalog_replay(row, width, role, label, href):
    if row["width"] != width:
        return False
    language = "zh" if re.search(r"[\u3400-\u9fff]", label) else "en"
    if row["lang"] != language:
        return False
    if row["kind"] == "menu":
        return role == "menuitem" and row["destination"] == href and row.get("hitTest", {}).get("inside")
    if row["kind"] == "rating":
        return role == "tab" and label.startswith("RMP") and ("Loading review" in label or "正在读取" in label)
    if row["kind"] == "cloud":
        return role == "button" and label in {"Full word cloud", "Collapse word cloud"}
    return row["kind"] == "retry" and role == "button" and label in {"Retry","重试"}

catalog_tests = completed(args.catalog_recovery)
release_tests = completed(args.release_notice)
file_tests = {(r["revision"],r["name"],r["width"]) for r in completed(args.inputs) if r.get("accept") == ".json"}
rows = []
failed_attempts = []
total = Counter()
reasons = Counter()
all_families = []
business_total = Counter()
for f in sorted(args.controls.glob("*/coverage.json")):
    data = read(f)
    if not data["states"]:
        raise ValueError("Empty job: " + str(f))
    roots = {c["key"] for c in data["states"][0]["controls"]}
    occurrences = Counter(c["key"] for state in data["states"] for c in state["controls"])
    actions = {a["key"]: a for a in data["actions"]}
    for attempt in [*data.get("previousFailures", []), *data["actions"]]:
        if attempt["status"] != "failed":
            continue
        error = attempt.get("error", "")
        diagnostics = re.sub(r"\x1b\[[0-9;]*m", "", attempt.get("diagnostics", ""))
        text = error + "\n" + diagnostics
        reason = next((label for pattern, label in (
            ("strict mode violation", "ambiguous locator"),
            ("intercepts pointer", "pointer obstructed"),
            ("not attached", "detached during rerender"),
            ("Execution context was destroyed", "document changed during observation"),
            ("unavailable when replaying", "earlier replay step unavailable"),
            ("Missing target", "target missing in replayed state"),
            ("Timeout", "actionability timeout"),
        ) if pattern.lower() in text.lower()), "other error")
        failed_attempts.append(dict(job=f.parent.name, revision=data["revision"], key=attempt["key"],
            sourceState=attempt["state"], chain=json.dumps(attempt["chain"],ensure_ascii=False),
            attemptReason=reason,error=error,diagnostics=diagnostics,
            latestRawOutcome=actions.get(attempt["key"],{}).get("status","no final action")))
    excluded = defaultdict(set)
    for x in data["excluded"]:
        excluded[x["key"]].add(x["reason"])
    reached = set()
    for state in data["states"]:
        if not state["chain"] or data["path"].split("?")[0] == state["url"].split("?")[0]:
            reached.update(c["key"] for c in state["controls"])
    records = []
    counts = Counter()
    for key in occurrences:
        region,role,label,href,action,kind,surface = json.loads(key)
        layer = "initial" if key in roots else "nested"
        a = actions.get(key)
        reason = ""
        fixed_revision = ""
        if a:
            status = a["status"]
            if status == "failed" and (data["revision"],data["name"],data["width"],label) in overrides:
                status = "verified on directed replay"
            elif status == "failed":
                reason = a.get("error", "")
                if data["name"] == "home":
                    matching = next((r for r in catalog_tests if r["revision"] == data["revision"] and catalog_replay(r,data["width"],role,label,href)), None)
                    if matching:
                        status = "verified in directed catalog state"
                    else:
                        fixed = next((r for r in release_tests if r["revision"] != data["revision"] and catalog_replay(r,data["width"],role,label,href)), None)
                        if fixed:
                            fixed_revision = fixed["revision"]
        elif kind == "password" and (data["revision"],data["name"],data["width"],label) in masked:
            status = "verified synthetic masked input"
        elif kind == "file" and data["name"] == "admin-rmp" and (data["revision"],data["name"],data["width"]) in file_tests:
            status = "verified synthetic file selection"
        else:
            why = excluded[key]
            status = "excluded"
            priority = ("per-route action budget", "exploration depth", "external link", "browser or provider", "direct API", "file selection", "requires a reviewer", "requires personal", "site chrome", "inert", "disabled", "focus region", "equivalent")
            reason = next((r for prefix in priority for r in sorted(why) if r.startswith(prefix)), "")
            if not reason:
                reason = ("destination controls catalogued on their own route" if key not in reached
                          else "visible in captured state without matching activation record")
            reasons[reason] += 1
        counts[(layer,status)] += 1
        total[(layer,status)] += 1
        records.append(dict(layer=layer,status=status,reason=reason,verifiedAfterFix=fixed_revision,role=role,label=label,href=href,
                            inputType=kind,action=action,region=region,surface=surface,occurrences=occurrences[key]))
    summary = lambda counter: {k:dict(sorted((state,n) for (layer,state),n in counter.items() if layer==k))
                               for k in ("initial","nested")}
    business = Counter(counts)
    tag_fields = defaultdict(list)
    for record in records:
        if record["role"] != "textbox":
            continue
        # The pre-fix collection form put the removable tag chips and help
        # inside the input label. Preserve every observed label in the raw CSV.
        prefix = next((value for value in ("Your tags", "自定义标签") if record["label"].startswith(value)), None)
        if prefix:
            tag_fields[(record["region"], record["surface"], prefix)].append(record)
    for (region, surface, label), variants in tag_fields.items():
        if len(variants) < 2:
            continue
        for v in variants:
            business[v["layer"], v["status"]] -= 1
        layer = "initial" if any(v["layer"] == "initial" for v in variants) else "nested"
        exercised = next((v for v in variants if v["status"] not in {"excluded","failed"}), None)
        outcome = exercised["status"] if exercised else ("failed" if any(v["status"] == "failed" for v in variants) else "excluded")
        business[layer, outcome] += 1
        all_families.append(dict(job=f.parent.name,region=region,surface=surface,label=label,
                                 variants=len(variants),occurrences=sum(v["occurrences"] for v in variants),
                                 status=outcome,originalLabels=[v["label"] for v in variants]))
    business_total.update(business)
    rows.append(dict(job=f.parent.name,revision=data["revision"],fixture=data["fixtureHash"],businessCounts=summary(business),
                     states=len(data["states"]),occurrences=sum(occurrences.values()),counts=summary(counts),
                     missingFixtures=data["unconfigured"],errors=sorted(set(data["errors"]))))
    (args.output/(f.parent.name+".json")).write_text(json.dumps(records,ensure_ascii=False,indent=1))
    with (args.output/(f.parent.name+".csv")).open("w",newline="") as stream:
        writer=csv.DictWriter(stream,fieldnames=list(records[0]))
        writer.writeheader();writer.writerows(records)
result=dict(jobs=len(rows),states=sum(r["states"] for r in rows),occurrences=sum(r["occurrences"] for r in rows),
            counts=summary(total),businessCounts=summary(business_total),tagFieldFamilies=all_families,exclusions=dict(reasons.most_common()),routes=rows)
if failed_attempts:
    with (args.output/"failed-attempts.csv").open("w", newline="") as stream:
        csv_writer = csv.DictWriter(stream, fieldnames=list(failed_attempts[0]))
        csv_writer.writeheader()
        csv_writer.writerows(failed_attempts)
(args.output/"summary.json").write_text(json.dumps(result,ensure_ascii=False,indent=2))
markup=['<!doctype html><meta charset="utf-8"><title>Control ledger / 控件记录</title><style>body{font:16px/1.5 system-ui;max-width:78rem;margin:2rem auto;padding:0 1rem}table{border-collapse:collapse}td,th{text-align:left;padding:.3rem;border-bottom:1px solid #bbb}pre{white-space:pre-wrap}</style><h1>Control ledger / 控件记录</h1>',
        '<p>Each route and viewport counts one identity once. Initial and nested columns are disjoint. Occurrences retain every appearance. Replayed failures retain the original records in coverage.json.</p>',
        '<p>每个路由、视口内按语义控件去重。初始与嵌套控件互斥。出现次数保留所有状态中的重复记录，定向复测保留首次失败记录。</p>',
        '<pre>'+html.escape(json.dumps(result["counts"],ensure_ascii=False,indent=2))+'</pre>',
        ('<details><summary>Collection tag input variants / 标签输入框的重复标签</summary><p>Raw counts above retain every distinct accessible name. Business counts group changing labels of the same tag input within one named dialog, route, language and viewport. The JSON summary includes every original label.</p><pre>'+html.escape(json.dumps(result["businessCounts"],ensure_ascii=False,indent=2))+'</pre></details>'),
        '<table><tr><th>Route / 路由</th><th>States / 状态</th><th>Occurrences / 出现</th><th>Initial / 初始</th><th>Nested / 嵌套</th><th>Evidence / 证据</th></tr>']
for r in rows:
    name=r["job"]
    cells=[name,r["states"],r["occurrences"],sum(r["counts"]["initial"].values()),sum(r["counts"]["nested"].values())]
    markup.append("<tr>"+"".join("<td>"+html.escape(str(c))+"</td>" for c in cells)+f'<td><a href="{name}.csv">CSV</a> · <a href="{name}.json">JSON</a></td></tr>')
if failed_attempts:
    markup.append('</table><p><a href="failed-attempts.csv">Original failures and replay outcomes / 原始失败及复测结果</a></p><table>')
markup+=['</table><h2>Exclusions / 未触发原因</h2><pre>',html.escape(json.dumps(result["exclusions"],ensure_ascii=False,indent=2)),'</pre>']
(args.output/"index.html").write_text("".join(markup))
print(result["jobs"],result["states"],result["occurrences"],result["counts"])

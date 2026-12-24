"""Independent, local CP-SAT reference for the discrete term allocator.

Read a JSON array of PlacementProblem objects on stdin. Output placements and
objective values only. No network, files, solver logs or identity information.
The supplied problems must already be compiled from a single reference/term
scope. This model checks placement, not the correctness of a scraped rule.
"""

import json
import sys

from ortools.sat.python import cp_model

PARAMETERS = {"num_search_workers": 1, "max_time_in_seconds": 3,
              "max_number_of_conflicts": 200000, "random_seed": 20261212}


class Unsupported(ValueError):
    """Outside the independent model's supported subset."""


def integer(n, limit=1_000_000_000):
    if type(n) is not int or not 0 <= n <= limit:
        raise Unsupported("integer_range")
    return n


def solve(problem):
    try:
        return _solve(problem)
    except Unsupported as err:
        return {"status": "UNSUPPORTED", "reason": str(err), "proven": []}


def _solve(problem):
    courses, fixed, base = problem["variables"], problem["fixed"], problem["base"]
    if len(courses) > 180 or not 1 <= len(base) <= 12 or len(problem.get("locked", [])) > 180:
        raise Unsupported("dimensions")
    if problem.get("guided") or "existingMix" in problem:
        raise Unsupported("guided_or_mix")
    mode = problem.get("mode", "partial")
    if mode not in ("strict", "partial"):
        raise Unsupported("coverage_mode")
    capacity = integer(problem["capacity"])
    heavy_limit = integer(problem["heavyLimit"])
    between = problem.get("betweenTerms", [0] * len(base))
    if len(between) != len(base):
        raise Unsupported("between_terms")
    model = cp_model.CpModel()
    choices = {}
    rows, missing, required, costs = [], [], [], []
    for i, course in enumerate(courses):
        code = course["code"]
        if code in choices or code in fixed:
            raise Unsupported("course_identity")
        if len(course["slots"]) > 128:
            raise Unsupported("slots")
        choices[code] = []
        seen = set()
        for j, slot in enumerate(course["slots"]):
            term = integer(slot["at"], len(base) - 1)
            key = (term, slot.get("campus"), slot.get("slotId", j))
            if key in seen:
                raise Unsupported("duplicate_slot")
            seen.add(key)
            x = model.new_bool_var(f"x_{i}_{j}")
            choices[code].append((term, x))
            rows.append((code, slot, x, key))
        omitted = model.new_bool_var(f"omit_{i}")
        model.add_exactly_one([omitted, *(x for _, x in choices[code])])
        missing.append(omitted)
        if mode == "strict":
            model.add(omitted == 0)
        if not course["path"].startswith("degree/elective/"):
            required.append(omitted)

    # Each selected disjunction chooses exactly one valid witness. Review
    # costs follow that witness. No numeric penalty stands for infeasibility.
    def require(node, term, active):
        op = node["op"]
        if op == "review":
            costs.append(integer(node.get("cost", 1), 1000000) * active)
        elif op == "false":
            model.add(active == 0)
        elif op == "course":
            name = node["code"]

            def matches(other):
                return {"before": other < term, "by": other <= term,
                        "together": other == term}[node["order"]]

            support = (int(matches(fixed[name])) if name in fixed else
                       sum(x for at, x in choices.get(name, []) if matches(at)))
            model.add(active <= support)
        elif op in ("all", "any"):
            if not node["args"]:
                model.add(active == 0)
            elif op == "all":
                for child in node["args"]:
                    require(child, term, active)
            else:
                witnesses = [model.new_bool_var("") for _ in node["args"]]
                model.add(sum(witnesses) == active)
                for child, witness in zip(node["args"], witnesses):
                    require(child, term, witness)
        else:
            raise Unsupported("predicate")

    # Mandatory locks are already counted in base and fixed.
    locks = []
    for lock in problem.get("locked", []):
        code, slot = lock["code"], lock["slot"]
        if fixed.get(code) != slot["at"]:
            raise Unsupported("lock_identity")
        locks.append((code, slot, model.new_constant(1), None))
    for code, slot, x, _ in rows + locks:
        if slot.get("practicum"):
            raise Unsupported("practicum")
        t = integer(slot["at"], len(base) - 1)
        if slot.get("minPrior"):
            done = (integer(problem.get("prior", 0)) + integer(between[t])
                    + integer(base[t].get("tentativePrior", 0))
                    + sum(integer(b["amount"]) - integer(b.get("unverified", 0)) for b in base[:t]))
            prior = sum(y * integer(s["amount"]) for _, s, y, _ in rows if s["at"] < t)
            model.add(done + prior >= integer(slot["minPrior"])).only_enforce_if(x)
        for banned in slot["excludes"]:
            if banned != code:
                model.add(x + int(banned in fixed) + sum(y for _, y in choices.get(banned, [])) <= 1)
        for later in slot.get("beforeCreditOf", []):
            if later in fixed and fixed[later] <= t:
                model.add(x == 0)
            else:
                model.add(x + sum(y for at, y in choices.get(later, []) if at <= t) <= 1)
        for predicate in slot["depends"]:
            require(predicate, t, x)
        costs.append(len(slot["review"]) * x)

    balance = [x * integer(slot.get("timingCost", 0)) for _, slot, x, _ in rows]
    for t, load in enumerate(base):
        here = [(x, s) for _, s, x, _ in rows if s["at"] == t]
        occupied = integer(load["amount"]) + integer(load.get("reserve", 0))
        amount = occupied + sum(x * integer(s["amount"]) for x, s in here)
        effort = integer(load["effort"], 5000) + sum(x * integer(s["effort"], 100) for x, s in here)
        heavy = integer(load["heavy"]) + sum(x * integer(s["heavy"]) for x, s in here)
        if load["blocked"] or occupied > capacity or load["heavy"] > heavy_limit:
            model.add(sum(x for x, _ in here) == 0)
        else:
            model.add(heavy <= heavy_limit)
            model.add(amount <= capacity)
        # Non-negative millionths of an hour, rounded half up to tenths.
        tenths = model.new_int_var(0, 20000, "")
        model.add_division_equality(tenths, amount + 50000, 100000)
        credit_cost = model.new_int_var(0, 20000**2, "")
        model.add_multiplication_equality(credit_cost, tenths, tenths)
        strain_cost = model.new_int_var(0, 23000**2, "")
        model.add_multiplication_equality(strain_cost, effort, effort)
        balance.append(credit_cost + 400 * strain_cost + tenths * t)

    objectives = [("omitted", sum(missing)), ("caution", sum(costs)), ("score", sum(balance))]
    if len(required) != len(missing):
        objectives.insert(0, ("requiredMissing", sum(required)))
    solver = cp_model.CpSolver()
    for param, value in PARAMETERS.items():
        setattr(solver.parameters, param, value)
    result = {"mode": mode, "parameters": PARAMETERS, "stages": [],
              "proven": [False] * len(objectives)}
    for i, (name, objective) in enumerate(objectives):
        model.minimize(objective)
        status = solver.solve(model)
        if status == cp_model.MODEL_INVALID:
            raise ValueError("Invalid CP-SAT model")
        ok = status == cp_model.OPTIMAL
        result["status"] = solver.status_name(status)
        result["proven"][i] = ok
        result["stages"].append({"name": name, "status": result["status"], "proven": ok,
                                 "branches": solver.num_branches, "bound": solver.best_objective_bound})
        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            selected = {code: key for code, _, x, key in rows if solver.boolean_value(x)}
            result.update({key: solver.value(expr) for key, expr in objectives})
            result.update(requiredMissing=solver.value(sum(required)),
                          assignment={c: k[0] for c, k in selected.items()},
                          campuses={c: k[1] for c, k in selected.items()},
                          slotIds={c: k[2] for c, k in selected.items()})
            result["stages"][-1]["value"] = result[name]
        if not ok:
            break
        model.add(objective == result[name])
    return result


if __name__ == "__main__":
    problems = json.load(sys.stdin)
    if not isinstance(problems, list) or len(problems) > 100:
        raise ValueError("Expected up to 100 problems")
    json.dump([solve(problem) for problem in problems], sys.stdout)

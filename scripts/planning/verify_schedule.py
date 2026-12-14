"""Independent, local CP-SAT reference for the discrete term allocator.

Read a JSON array of PlacementProblem objects on stdin. Output placements and
objective values only. No network, files, solver logs or identity information.
The supplied problems must already be compiled from a single reference/term
scope. This model checks placement, not the correctness of a scraped rule.
"""

import json
import sys

from ortools.sat.python import cp_model

INF = 1_000_000


def solve(problem):
    model = cp_model.CpModel()
    courses = problem["variables"]
    fixed = problem["fixed"]
    per_term = problem["base"]
    if len(courses) > 180 or not 1 <= len(per_term) <= 12:
        raise ValueError("Invalid dimensions")
    assigned = {}
    options = {}
    for i, course in enumerate(courses):
        code = course["code"]
        if code in assigned or code in fixed:
            raise ValueError("Repeated course")
        choices = {}
        for slot in course["slots"]:
            term = slot["at"]
            if term in choices or not 0 <= term < len(per_term):
                raise ValueError("Invalid placement")
            choices[term] = model.new_bool_var(f"x_{i}_{term}")
            options[code, term] = slot
        model.add_at_most_one(choices.values())
        assigned[code] = choices

    def risk(node, term):
        op = node["op"]
        if op == "review":
            return node.get("cost", 1)
        if op == "false":
            return INF
        if op == "course":
            code = node["code"]

            def usable(other):
                return {"before": other < term, "by": other <= term,
                        "together": other == term}[node["order"]]

            if code in fixed:
                return 0 if usable(fixed[code]) else INF
            eligible = [x for t, x in assigned.get(code, {}).items() if usable(t)]
            return INF * (1 - sum(eligible))
        args = [risk(a, term) for a in node["args"]]
        if not args:
            return INF
        if op == "all":
            return sum(args)
        if op != "any":
            raise ValueError("Unknown predicate")
        best = model.new_int_var(0, INF, "")
        model.add_min_equality(best, [INF, *args])
        return best

    costs = []
    constraints = [(code, term, slot, assigned[code][term])
                   for (code, term), slot in options.items()]
    # Existing placements are mandatory, but their loads are already in base.
    for lock in problem.get("locked", []):
        slot = lock["slot"]
        term = slot["at"]
        if not 0 <= term < len(per_term):
            raise ValueError("Invalid locked placement")
        required = model.new_bool_var("")
        model.add(required == 1)
        constraints.append((lock["code"], term, slot, required))
    for code, term, slot, x in constraints:
        if slot.get("minPrior"):
            done = problem.get("prior", 0) + sum(base["amount"] - base.get("unverified", 0) for base in per_term[:term])
            prior = sum(assigned[c][t] * s["amount"] for (c, t), s in options.items() if t < term)
            model.add(done + prior >= slot["minPrior"]).only_enforce_if(x)
        for banned in slot["excludes"]:
            if banned == code:
                continue
            if banned in fixed:
                model.add(x == 0)
            else:
                model.add(x + sum(assigned.get(banned, {}).values()) <= 1)
        penalty = sum(risk(p, term) for p in slot["depends"]) + len(slot["review"])
        actual = model.new_int_var(0, INF - 1, "")
        model.add(actual == penalty).only_enforce_if(x)
        model.add(actual == 0).only_enforce_if(~x)
        costs.append(actual)

    balance = [assigned[c][t] * slot.get("timingCost", 0)
               for (c, t), slot in options.items() if slot.get("timingCost")]
    for term, base in enumerate(per_term):
        present = [(assigned[c][term], slot) for (c, t), slot in options.items() if t == term]
        if base["blocked"]:
            model.add(sum(x for x, _ in present) == 0)
        else:
            model.add(base["heavy"] + sum(x * s["heavy"] for x, s in present)
                      <= problem["heavyLimit"])
            model.add(base["amount"] + sum(x * s["amount"] for x, s in present)
                      <= problem["capacity"])
        amount = base["amount"] + sum(x * s["amount"] for x, s in present)
        effort = base["effort"] + sum(x * s["effort"] for x, s in present)
        tenths = model.new_int_var(0, 100000, "")
        model.add_division_equality(tenths, amount + 50000, 100000)
        credit_cost = model.new_int_var(0, 100000**2, "")
        model.add_multiplication_equality(credit_cost, tenths, tenths)
        strain_cost = model.new_int_var(0, 10000**2, "")
        model.add_multiplication_equality(strain_cost, effort, effort)
        balance.append(credit_cost + 400 * strain_cost + tenths * term)
    missing = len(courses) - sum(x for row in assigned.values() for x in row.values())
    solver = cp_model.CpSolver()
    solver.parameters.num_search_workers = 1
    solver.parameters.max_time_in_seconds = 3
    solver.parameters.random_seed = 20261212
    status = None
    # Lexicographic optimization without an arbitrary big weight for a missing
    # course. Never report a timeout or an incumbent as a proven optimum.
    proven = [False, False, False]
    for stage, objective in enumerate((missing, sum(costs), sum(balance))):
        model.minimize(objective)
        status = solver.solve(model)
        proven[stage] = status == cp_model.OPTIMAL
        if not proven[stage]:
            break
        model.add(objective == solver.value(objective))
    result = {"status": solver.status_name(status), "proven": proven}
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        result.update(
            omitted=solver.value(missing), caution=solver.value(sum(costs)),
            score=solver.value(sum(balance)),
            assignment={code: t for code, row in assigned.items() for t, var in row.items()
                        if solver.boolean_value(var)},
        )
    return result


if __name__ == "__main__":
    problems = json.load(sys.stdin)
    if not isinstance(problems, list) or len(problems) > 100:
        raise ValueError("Expected up to 100 problems")
    json.dump([solve(problem) for problem in problems], sys.stdout)

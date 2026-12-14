import { planSchema, type Plan } from "./model.ts";
import {
  refCodeParts,
  referenceEdition,
  type RefTree,
  type RefNode,
} from "./reference-model.ts";

export function sameReference(
  program: Plan["programs"][number],
  tree: RefTree,
) {
  const r = program.reference;
  return (
    r?.programId === tree.program.id &&
    r.versionId === tree.version.id &&
    r.edition === tree.edition &&
    r.treeId === tree.version.treeId
  );
}

export function minimums(node: RefNode) {
  const structure = node.rules.find((r) => r.kind === "anyxof");
  const minimum = (name: string) => {
    const values = node.rules
      .filter(
        (r) =>
          r.metric === name &&
          (r.family === "choices" || r.family === "membership") &&
          (r.comparison === "at_least" || r.comparison === "exactly") &&
          r.threshold !== null,
      )
      .map((r) => r.threshold!);
    return values.length ? Math.max(...values) : null;
  };
  const credits = minimum("credits");
  const courses =
    minimum("courses") ??
    (node.rules.some((r) => r.kind === "course") ? 1 : null);
  const all = structure?.comparison === "all";
  const optional = structure?.comparison === "if_needed";
  const children = structure?.threshold ?? null;
  const grade = node.rules.find((r) => r.kind === "mingrade")?.grade ?? null;
  const review =
    node.review ||
    !!node.excluded.length ||
    node.rules.some(
      (r) =>
        r.manual ||
        r.variable ||
        r.review !== "observed" ||
        ![
          "anyxof",
          "minxcourses",
          "minxunits",
          "course",
          "xfromcourseset",
          "computationorder",
        ].includes(r.kind) ||
        (r.kind === "xfromcourseset" &&
          (!["at_least", "exactly"].includes(r.comparison ?? "") ||
            /attributes?|enrollment tags?|grades? (?:of|in)|manually defined/i.test(
              r.wording,
            ))),
    );
  const exactly = (metric: string) =>
    node.rules.some(
      (r) =>
        r.comparison === "exactly" &&
        r.metric === metric &&
        (r.family === "choices" || r.family === "membership"),
    );
  return {
    all,
    optional,
    children,
    courses,
    credits,
    grade,
    review,
    restricted: node.review || node.rules.some((r) => r.manual || r.variable),
    exactChildren: structure?.comparison === "exactly" && children !== null,
    exactCredits: exactly("credits"),
    exactCourses: exactly("courses"),
  };
}

export function projectReference(current: Plan, tree: RefTree): Plan {
  const { program, version, nodes, edition } = tree;
  if (
    edition !== referenceEdition ||
    !version.treeId ||
    !nodes.length ||
    nodes[0].path !== "0" ||
    version.state === "metadata_only" ||
    version.state === "hold" ||
    program.hold ||
    nodes.length + tree.omitted !== version.nodeCount ||
    !program.versions.some(
      (v) => v.id === version.id && v.treeId === version.treeId,
    )
  )
    throw Error("reference_not_available");
  const id =
    "ref-" +
    program.id +
    "-" +
    version.id +
    "-" +
    version.treeId.split(".")[1].slice(0, 12);
  const documentId = "doc-" + id;
  if (current.programs.some((p) => sameReference(p, tree))) return current;
  const ids = new Map(nodes.map((n, i) => [n.path, id + "-" + (i + 1)]));
  if (
    ids.size !== nodes.length ||
    nodes.some((n) => (n.parent ? !ids.has(n.parent) : n.path !== "0"))
  )
    throw Error("invalid_reference");
  const exclusions = new Map<string, Set<string>>();
  const requirements = nodes.map((n): Plan["requirements"][number] => {
    const {
      all,
      children,
      courses,
      credits,
      grade,
      review,
      optional,
      restricted,
      exactChildren,
      exactCourses,
      exactCredits,
    } = minimums(n);
    const banned = new Set(n.parent ? exclusions.get(n.parent) : undefined);
    n.excluded.forEach((code) => banned.add(code));
    exclusions.set(n.path, banned);
    const kind = all
      ? "all"
      : children
        ? "any"
        : credits
          ? "credits"
          : courses
            ? "courses"
            : "unknown";
    return {
      id: ids.get(n.path)!,
      parentId: n.parent ? ids.get(n.parent)! : null,
      documentId,
      programId: id,
      title: n.title,
      kind,
      minimumCourses: courses,
      minimumCredits: credits,
      page: null,
      referenceRule: {
        path: n.path,
        children,
        grade,
        check: n.check,
        review: review || !!n.unresolved.length,
        optional,
        priority: n.priority,
        ...(restricted && { restricted }),
        ...(exactChildren && { exactChildren }),
        ...(exactCourses && { exactCourses }),
        ...(exactCredits && { exactCredits }),
      },
      // No completion, allocation or declaration is inferred from a reference.
      alternatives:
        n.check || restricted
          ? []
          : n.options
              .filter((code) => !banned.has(code))
              .flatMap((code) => {
                const parsed = refCodeParts(code);
                return parsed
                  ? [{ ...parsed, evidenceRole: "option" as const }]
                  : [];
              }),
    };
  });
  const next = planSchema.safeParse({
    ...current,
    ...(current.hiddenPrograms?.includes(program.code)
      ? {
          hiddenPrograms: current.hiddenPrograms.filter(
            (c) => c !== program.code,
          ),
        }
      : {}),
    documents: [
      ...current.documents,
      {
        id: documentId,
        source: "manual",
        pdfOrigin: "export",
        auditMode: "unknown",
        catalogTerm: null,
      },
    ],
    programs: [
      ...current.programs,
      {
        id,
        documentId,
        title: program.title,
        code: program.code,
        declaration: "undeclared",
        catalogTerm: null,
        appliedVersion: /^(AU|SP|SU)20\d{2}$/.test(version.label)
          ? version.label
          : null,
        remainingCredits: null,
        reference: {
          edition,
          programId: program.id,
          career: program.career,
          campuses: program.campuses,
          versionId: version.id,
          treeId: version.treeId,
          label: version.label,
          state: version.state,
        },
      },
    ],
    requirements: [...current.requirements, ...requirements],
  });
  if (!next.success) throw Error("reference_plan_limit");
  return next.data;
}

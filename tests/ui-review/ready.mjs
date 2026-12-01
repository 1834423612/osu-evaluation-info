// A rendered <main> is shared by the loading view and the hydrated workspace.
export function fixtureMarker(scenario, expected) {
  return (
    {
      calendar: /Study group/,
      planning: /MATH\s*1151/i,
      saved: /Calculus I/,
    }[scenario] ?? expected
  );
}

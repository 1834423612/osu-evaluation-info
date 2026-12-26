// Keep marks outside the A–E scale neutral. The fallback palette also works
// on search cards and plan rows outside the course workspace.
export function gradeColor(label: string): string {
  switch (label) {
    case "A":
    case "A-":
      return "var(--dw-green, light-dark(#196856, #91d7bd))";
    case "B+":
    case "B":
    case "B-":
      return "var(--dw-blue, light-dark(#386584, #a0cae5))";
    case "C+":
    case "C":
    case "C-":
      return "var(--dw-amber, light-dark(#88601d, #e9c176))";
    case "D+":
    case "D":
      return "light-dark(#a44819, #f7aa7a)";
    case "E":
      return "var(--dw-red, light-dark(#a52e42, #f3a1af))";
    default:
      return "var(--muted)";
  }
}

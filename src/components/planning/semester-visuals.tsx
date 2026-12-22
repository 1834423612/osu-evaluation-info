import { Iconify } from "@/components/ui/icons";

// The adjacent term/subject is always text. These marks make successive
// semesters and subjects easy to follow without relying on color alone.
export function SeasonMark({
  term,
  size = 36,
}: {
  term: string;
  size?: number;
}) {
  const autumn = /^(autumn|fall|1\d{2}8$)/i.test(term);
  const spring = /^(spring|1\d{2}2$)/i.test(term);
  const summer = /^(summer|1\d{2}4$)/i.test(term);
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={
        "inline-grid shrink-0 place-items-center rounded-xl " +
        (autumn
          ? "bg-[#ffead9] text-[#bb500c]"
          : spring
            ? "bg-[#d7f6e8] text-[#0c795f]"
            : summer
              ? "bg-[#daedff] text-[#2361b3]"
              : "bg-[#ecebf5] text-[#514e78]")
      }
    >
      <Iconify
        size={Math.round(size * 0.57)}
        strokeWidth={2}
        iconify={
          autumn
            ? "lucide:leaf"
            : spring
              ? "lucide:sprout"
              : summer
                ? "lucide:sun"
                : "lucide:calendar-days"
        }
      />
    </span>
  );
}

function subjectIcon(code: string) {
  if (/^(MATH|STAT|ACTUAR|DATA|QBUS)/.test(code)) return "lucide:sigma";
  if (/^(ENG(L|W)|WRIT|LING|ESL|EDUTL)/.test(code)) return "lucide:pen-tool";
  if (/^(CSE|CIS|COMPST|CYBR|ISE|ECE|ENGR|MECH)/.test(code))
    return "lucide:terminal";
  if (/^(PSYCH|NEURO)/.test(code)) return "lucide:brain";
  if (/^(BIO|EEOB|ANAT|MOLGEN|MICR|ANIM)/.test(code)) return "lucide:dna";
  if (/^(PHYS|ASTRO)/.test(code)) return "lucide:atom";
  if (/^(CHEM|CBE|SCI)/.test(code)) return "lucide:flask-conical";
  if (/^(ECON|BUSFIN|FIN|AEDE)/.test(code))
    return "lucide:chart-no-axes-combined";
  if (/^(ACCT|BUSOBA)/.test(code)) return "lucide:calculator";
  if (/^(BUS|MGMT)/.test(code)) return "lucide:briefcase";
  if (/^(SOCI|SOCW|COMM|WGSST|ANTH|CRIM|HDFS)/.test(code))
    return "lucide:users";
  if (/^(NURS|HTHR|PUBH|HUMN|KNS)/.test(code)) return "lucide:heart-pulse";
  if (/^(GEOG|INTST|FREN|CHIN|SPAN|ARAB|JAPAN|GERM|ITAL|KOREA)/.test(code))
    return "lucide:globe";
  if (/^(HIST|POL|CIVIC|CLAS|PHIL)/.test(code)) return "lucide:landmark";
  if (/^(ART|DESIGN|THEAT|FILM)/.test(code)) return "lucide:palette";
  if (/^(MUSIC|DANCE)/.test(code)) return "lucide:music";
  if (/^(ENV|ENR|EARTH|AGRI)/.test(code)) return "lucide:trees";
  if (/^(GENED|EXP|EHE|ESHESA)/.test(code)) return "lucide:compass";
  return "lucide:book-open";
}

export function SubjectMark({
  subject,
  size = 36,
}: {
  subject: string;
  size?: number;
}) {
  const code = subject.toUpperCase().trim();
  const icon = subjectIcon(code);
  const tint = /^(MATH|STAT|CSE|CIS|ECE|ENGR|ISE|DATA|PHYS|CYBR)/.test(code)
    ? "bg-[#e7efff] text-[#335fbc]"
    : /^(BUSFIN|ECON|ACCT|BIO|ENV|ENR|EEOB|ANAT|AEDE|MICR)/.test(code)
      ? "bg-[#dff5ec] text-[#0d755b]"
      : /^(BUS|HIST|PHIL|POL|CIVIC|CLAS|CHEM|CBE)/.test(code)
        ? "bg-[#fff0da] text-[#9c5109]"
        : /^(ENGL|EDUTL|SOC|ART|COMM|MUSIC|NURS|HUMN|PSYCH|NEURO)/.test(code)
          ? "bg-[#fce6ef] text-[#a03665]"
          : "bg-[#eeeafe] text-[#6945b1]";
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={
        "inline-grid shrink-0 place-items-center rounded-[10px] " + tint
      }
    >
      <Iconify
        size={Math.round(size * 0.55)}
        strokeWidth={1.9}
        iconify={icon}
      />
    </span>
  );
}

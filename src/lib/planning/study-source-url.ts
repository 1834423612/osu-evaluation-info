import entry from "./college-entry-snapshot.json" with { type: "json" };
import exploration from "./exploration-snapshot.json" with { type: "json" };
import { programSources } from "./transition-programs.ts";
import { publicUrl } from "./curriculum.ts";

export const catalogSource = "https://classes.osu.edu/";
// Reviewed paths only. An OSU hostname alone does not make a report public.
const registered = new Set<string>([
  catalogSource,
  ...Object.values(entry.urls),
  exploration.urls.timeline,
  ...programSources,
  "https://advising.engineering.osu.edu/current-students/applying-your-major",
  "https://advising.engineering.osu.edu/enroll-engineering-program",
  "https://art.osu.edu/ugrad-studies/portfolio",
  "https://ati.osu.edu/sites/ati/files/site-library/site-documents/Academic_Affairs/Campus%20Change%20Request%20Form%20-%20ATI%20Updated%20July%2020.pdf",
  "https://aviation.osu.edu/getting-flight-slot",
  "https://comm.osu.edu/undergraduate/pre-major/declaring",
  "https://cph.osu.edu/future-students/undergraduate-admissions",
  "https://cph.osu.edu/students/undergraduate/student-handbook/admissions",
  "https://cse.osu.edu/undergraduate/admission-major",
  "https://csw.osu.edu/wp-content/uploads/2024/10/BSSW-Handbook-25.pdf",
  "https://dance.osu.edu/prospective-students/apply-bfa",
  "https://data-analytics.osu.edu/major/apply",
  "https://design.osu.edu/undergrad/apply",
  "https://ehe.osu.edu/current-ehe-undergraduate-students/advising-basics/declaring-major-minor",
  "https://fisher.osu.edu/undergraduate/academics/specializations/business-management",
  "https://glenn.osu.edu/campus-change",
  "https://gpadmissions.osu.edu/programs/program.aspx?prog=0356",
  "https://gpadmissions.osu.edu/programs/program.aspx?prog=0357",
  "https://hrs.osu.edu/academics/undergraduate-programs/health-sciences/traditional-program-admissions",
  "https://hrs.osu.edu/academics/undergraduate-programs/medical-laboratory-science/admissions-details",
  "https://hrs.osu.edu/academics/undergraduate-programs/radiologic-science-and-therapy/admissions-details",
  "https://hrs.osu.edu/academics/undergraduate-programs/respiratory-therapy/admissions-details",
  "https://hrs.osu.edu/future-students/how-to-apply/undergraduate-students",
  "https://knowlton.osu.edu/campus-change",
  "https://knowlton.osu.edu/changing-your-major",
  "https://math.osu.edu/undergrad/current-majors/actsci/pre-major",
  "https://math.osu.edu/undergrad/future-students/current-osu",
  "https://medicine.osu.edu/education/undergraduate/biomedical-science/admissions/faqs",
  "https://music.osu.edu/future/admissions/faq",
  "https://neurosciencemajor.osu.edu/advising/declare",
  "https://nursing.osu.edu/academics/undergraduate/pre-nursing",
  "https://nursing.osu.edu/degrees-programs/second-year-enrollment",
  "https://online.osu.edu/bachelors-degree/bs-social-work/",
  "https://online.osu.edu/frequently-asked-questions/how-long-does-the-ohio-states-online-rdh-to-bsdh-program-take-to-complete/",
  "https://pharmacy.osu.edu/education/undergraduate-programs/bachelor-science-pharmaceutical-sciences-bsps/admissions-1",
  "https://psychology.osu.edu/undergraduate/academic-advising/declare-major",
  "https://theatreandfilm.osu.edu/film-ohio-state-frequently-asked-questions",
  "https://ugeducation.osu.edu/advising/students/change-your-major",
  "https://undergrad.osu.edu/majors-and-academics/majors/detail/136",
  "https://undergrad.osu.edu/majors-and-academics/majors/detail/152",
  "https://undergrad.osu.edu/majors-and-academics/majors/detail/18",
  "https://undergrad.osu.edu/majors-and-academics/majors/detail/271",
  "https://undergrad.osu.edu/majors-and-academics/majors/detail/349",
  "https://undergrad.osu.edu/majors-and-academics/majors/detail/44",
  "https://undergrad.osu.edu/majors-and-academics/majors/detail/60",
  "https://undergrad.osu.edu/majors-and-academics/majors/detail/76",
  "https://undergrad.osu.edu/majors-and-academics/majors/detail/90",
]);
export function studySourceUrl(value: string) {
  if (typeof value !== "string" || value.length > 1024 || /[\s\\]/.test(value))
    return;
  const base = value.replace(/(?<=\.pdf)#page=[1-9]\d{0,3}$/, "");
  if (!registered.has(base)) return;
  if (
    publicUrl.safeParse(base).success ||
    /^https:\/\/gpadmissions\.osu\.edu\/programs\/program\.aspx\?prog=\d{4}$/.test(
      base,
    )
  )
    return value;
}

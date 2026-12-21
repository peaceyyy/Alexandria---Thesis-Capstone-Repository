export const ALEXANDRIA_GITHUB_URL =
  "https://github.com/peaceyyy/Alexandria---Thesis-Capstone-Repository";

export type CreditPerson = {
  name: string;
  role: string;
  contribution: string;
  githubUrl?: string;
  linkedinUrl?: string;
};

export type CreditAcknowledgment = {
  name: string;
  role?: string;
  note?: string;
};

export type CreditOrganization = {
  name: string;
  shortName: string;
  badge: string;
  isPrimary?: boolean;
  role: string;
  logoSrc: string;
  logoAlt: string;
  logoWidth: number;
  logoHeight: number;
  logoClassName: string;
};

export const ORIGIN_PARAGRAPHS: readonly string[] = [
  "DCISM students produce a lot of strong work every semester, yet most senior theses and capstones end up printed, tucked away in a cabinet, and hard to find. Anyone who wanted to learn from past research or build on top of an earlier project usually had to track down a senior and ask directly.",
  "Alexandria started from a practical push to go digital, cut down on paper waste, and put past and future work in one place where students can actually read and build on it. That is the whole point of research: seeing what came before you and carrying it further.",
];

export const CONTRIBUTORS: readonly CreditPerson[] = [
  {
    name: "Homer Adriel Dorin",
    role: "Project Head & Backend Engineer",
    contribution:
      "Initiated Alexandria and built authentication, admin workflows, backend services, database implementation, and deployment.",
    githubUrl: "https://github.com/peaceyyy",
    linkedinUrl: "https://www.linkedin.com/in/homeradrieldorin/",
  },
  {
    name: "Leira Bengil",
    role: "Frontend Design & Module Integration",
    contribution:
      "Frontend design, along with frontend and backend module implementation and linking.",
    linkedinUrl: "https://www.linkedin.com/in/luvleiyy/",
  },
  {
    name: "Ethan Andre Dalocanog",
    role: "UI/UX & Module Integration",
    contribution:
      "UI/UX functionality, along with frontend and backend module implementation and linking.",
    linkedinUrl: "https://www.linkedin.com/in/ethan-andre-dalocanog-817784317/",
  },
  {
    name: "Shane Benilde Mansueto",
    role: "Database Architect",
    contribution:
      "Sole designer of the database schema and a steady contrarian voice who kept challenging feature decisions.",
    githubUrl: "https://github.com/ShaneMansueto",
  },
  {
    name: "Dustin Jesse Balansag",
    role: "Frontend & UI Design",
    contribution: "Frontend development and UI design across the interface.",
    githubUrl: "https://github.com/Shironium09",
  },
  {
    name: "Matt Eron Cabarrubias",
    role: "Early Hosting & Infrastructure",
    contribution:
      "Hosted Alexandria on his Coolify setup before the migration to DCISM infrastructure.",
    githubUrl: "https://github.com/devliqht",
    linkedinUrl: "https://www.linkedin.com/in/devliqht/",
  },
];

export const ACKNOWLEDGMENTS: readonly CreditAcknowledgment[] = [
  {
    name: "Fr. Peter Fillo",
  },
];

export const ORGANIZATIONS: readonly CreditOrganization[] = [
  {
    name: "Computer and Information Sciences Council",
    shortName: "CISCO",
    badge: "Primary maintainer",
    isPrimary: true,
    role: "Maintains and operates Alexandria for the department.",
    logoSrc: "/brand/cisco-mark.png",
    logoAlt: "Computer and Information Sciences Council logo",
    logoWidth: 800,
    logoHeight: 800,
    logoClassName: "h-9 w-9",
  },
  {
    name: "Google Developer Groups — University of San Carlos",
    shortName: "GDG USC",
    badge: "Initial development",
    role: "Helped build the initial release alongside CISCO.",
    logoSrc: "/brand/gdg-usc-mark.png",
    logoAlt: "Google Developer Groups University of San Carlos mark",
    logoWidth: 329,
    logoHeight: 189,
    logoClassName: "h-6 w-auto",
  },
];

export const STACK_ITEMS: readonly string[] = [
  "Next.js",
  "React",
  "TypeScript",
  "Tailwind CSS",
  "PostgreSQL",
  "Supabase",
];

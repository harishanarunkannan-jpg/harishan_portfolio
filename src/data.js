/*
  All of the site's content lives here.
  "node" is an item's short name and place, in percent, on the map at the top.
*/

import novaNumbers from "../projects/nova/screenshots/chrome-numbers.png";
import novaListen from "../projects/nova/screenshots/windows-listen.png";
import novaWake from "../projects/nova/screenshots/windows-wake-word-while-minimized.png";
import novaDictation from "../projects/nova/screenshots/windows-dictation.png";
import novaHelp from "../projects/nova/screenshots/windows-help.png";
import novaContrast from "../projects/nova/screenshots/windows-high-contrast.png";
import hopscotchSearch from "../projects/hopscotch/docs/screenshots/search.png";
import hopscotchCompare from "../projects/hopscotch/docs/screenshots/compare.png";
import hopscotchStart from "../projects/hopscotch/docs/screenshots/start.png";
import hopscotchPhone from "../projects/hopscotch/docs/screenshots/search-phone.png";
import tigerHome from "./assets/projects/tiger_home.png";
import tigerAppointment from "./assets/projects/appointment.png";
import tigerBookings from "./assets/projects/bookings.png";
import tigerServices from "./assets/projects/services.png";
import tigerTeam from "./assets/projects/team.png";
import tigerMiddle from "./assets/projects/middle.png";
import lightCircuit from "./assets/projects/circuit.JPG";
import lightDiagram from "./assets/projects/diagram.png";
import lightDimensions from "./assets/projects/dimensions.png";
import lightGroup from "./assets/projects/group.JPG";
import lightPresentation from "./assets/projects/presentation.JPG";
import lightProcess from "./assets/projects/process.png";
import lightSchematic from "./assets/projects/schematic.png";
import taskflowHome from "./assets/projects/home.png";
import taskflowMulti from "./assets/projects/multi.png";
import taskflowPriority from "./assets/projects/priority.png";
import taskflowShare from "./assets/projects/share.png";
import taskflowSign from "./assets/projects/sign.png";
import taskflowDrag from "./assets/projects/drag.png";
import fanImage from "./assets/projects/fan.png";

const novaGallery = [
  {
    id: "numbers",
    label: "Numbered links in Chrome",
    image: novaNumbers,
  },
  {
    id: "listen",
    label: "Hearing a request",
    image: novaListen,
  },
  {
    id: "wake",
    label: "Woken while minimized",
    image: novaWake,
  },
  {
    id: "dictation",
    label: "Dictation",
    image: novaDictation,
  },
  {
    id: "help",
    label: "Command list",
    image: novaHelp,
  },
  {
    id: "contrast",
    label: "High contrast",
    image: novaContrast,
  },
];

const hopscotchGallery = [
  {
    id: "search",
    label: "Search results and the path the index took",
    image: hopscotchSearch,
  },
  {
    id: "compare",
    label: "Comparing search methods",
    image: hopscotchCompare,
  },
  {
    id: "start",
    label: "Start page",
    image: hopscotchStart,
  },
  {
    id: "phone",
    label: "On a phone",
    image: hopscotchPhone,
  },
];

const taskflowGallery = [
  {
    id: "sign",
    label: "Sign in",
    image: taskflowSign,
  },
  {
    id: "home",
    label: "Project board",
    image: taskflowHome,
  },
  {
    id: "priority",
    label: "Priorities",
    image: taskflowPriority,
  },
  {
    id: "multi",
    label: "My tasks",
    image: taskflowMulti,
  },
  {
    id: "drag",
    label: "Drag and drop",
    image: taskflowDrag,
  },
  {
    id: "share",
    label: "Team invite",
    image: taskflowShare,
  },
];

const tigerGallery = [
  {
    id: "home",
    label: "Home",
    image: tigerHome,
  },
  {
    id: "appointment",
    label: "Book an appointment",
    image: tigerAppointment,
  },
  {
    id: "bookings",
    label: "Manage bookings",
    image: tigerBookings,
  },
  {
    id: "services",
    label: "Services",
    image: tigerServices,
  },
  {
    id: "team",
    label: "Team",
    image: tigerTeam,
  },
  {
    id: "middle",
    label: "Home page, further down",
    image: tigerMiddle,
  },
];

const lightGallery = [
  {
    id: "circuit",
    label: "Circuit",
    image: lightCircuit,
  },
  {
    id: "schematic",
    label: "Schematic",
    image: lightSchematic,
  },
  {
    id: "diagram",
    label: "Diagram",
    image: lightDiagram,
  },
  {
    id: "process",
    label: "Process",
    image: lightProcess,
  },
  {
    id: "dimensions",
    label: "Dimensions",
    image: lightDimensions,
  },
  {
    id: "group",
    label: "Team",
    image: lightGroup,
  },
  {
    id: "presentation",
    label: "Client presentation",
    image: lightPresentation,
  },
];

const fanGallery = [
  {
    id: "fan",
    label: "CAD model",
    image: fanImage,
  },
];

const repoRoot =
  "https://github.com/harishanarunkannan-jpg/harishan_portfolio/tree/main/projects";

export const links = {
  github: "https://github.com/harishanarunkannan-jpg",
  linkedin: "https://www.linkedin.com/in/harishan-arunkannan-647190274/",
  email: "harishanarunkannan@gmail.com",
  resume: "/resume.pdf",
};

export const sections = [
  { id: "about", label: "About" },
  { id: "experience", label: "Experience" },
  { id: "skills", label: "Skills" },
  { id: "projects", label: "Projects" },
  { id: "contact", label: "Contact" },
];

export const languages = [
  "JavaScript",
  "TypeScript",
  "Python",
  "Java",
  "C",
  "C++",
  "C#",
  "SQL",
  "HTML",
  "CSS",
];

export const skills = [
  {
    title: "Frameworks and databases",
    items: ["React", "Node.js", "Express.js", "FastAPI", "REST APIs", "MySQL", "PostgreSQL"],
  },
  {
    title: "Testing",
    items: ["Unit", "Integration", "End-to-end", "Usability", "API debugging"],
  },
  {
    title: "Tools",
    items: ["Git", "GitHub", "Docker", "JWT", "bcrypt", "dnd-kit", "Arduino", "Onshape"],
  },
];

export const experience = [
  {
    id: "electra",
    node: { name: "Electra", x: 15, y: 69 },
    role: "Full-Stack Developer Intern",
    org: "Electra Projects, Riipen Level UP",
    dates: "Nov 2026 to Dec 2026",
    languages: ["TypeScript", "SQL"],
    software: ["PostgreSQL", "Docker", "Git", "GitHub"],
    points: [
      "Submitted 8 pull requests in two weeks for the ONE calling and social feed features.",
      "Built a call history API with missed-call counts, privacy settings and cursor pagination, reading up to 100 calls in two queries.",
      "Wrote 90+ unit and integration tests for call permissions, ring timeouts and feed ranking.",
      "Designed mockups and built the Calls and Feed pages with better colour contrast and English and French screen-reader labels.",
    ],
  },
  {
    id: "momentummind",
    node: { name: "MomentumMind", x: 27, y: 85 },
    role: "Full-Stack Developer Intern",
    org: "MomentumMind Research",
    dates: "Jan 2026 to Apr 2026",
    languages: ["JavaScript", "SQL", "HTML", "CSS"],
    software: ["React", "Node.js", "Express.js", "MySQL"],
    points: [
      "Built REST API endpoints with Node.js and Express.js and integrated them into React applications.",
      "Refactored React components to reduce unnecessary processing and make the code easier to maintain.",
      "Tested MySQL data storage and retrieval, and traced API responses to resolve front-end and back-end bugs.",
      "Ran usability tests on navigation and input flows to simplify the interface.",
    ],
  },
  {
    id: "all-time-greek",
    node: { name: "All Time Greek", x: 52, y: 95 },
    role: "Full-Stack Web Developer",
    org: "All Time Greek Website Creation",
    dates: "Oct 2025 to present",
    languages: ["Java", "JavaScript", "HTML", "CSS"],
    software: ["Git", "GitHub"],
    points: [
      "Build the restaurant website with object-oriented Java on the back end and a responsive HTML, CSS and JavaScript front end.",
      "Developed customer services including online meal booking, and manage source code and version history with Git and GitHub.",
    ],
  },
  {
    id: "nwac",
    node: { name: "NWAC", x: 74, y: 85 },
    role: "Web Designer & Publisher",
    org: "NWAC, remote",
    dates: "Jun 2025 to Sep 2026",
    languages: ["JavaScript", "HTML", "CSS"],
    software: ["Node.js"],
    points: [
      "Developed responsive web components with a peer developer, improving usability across desktop and mobile layouts.",
      "Turned stakeholder feedback into organized page structures and maintainable publishing workflows.",
      "Troubleshot page layout and display issues before publishing content.",
    ],
  },
  {
    id: "software-tester",
    node: { name: "Tester", x: 86, y: 69 },
    role: "Software Tester",
    org: "Independent",
    dates: "Jun 2026 to Aug 2026",
    languages: ["Python", "C#", "Java"],
    points: [
      "Tested peers' projects and reviewed sections of their code for errors and typos.",
      "Tried edge cases to find inputs that break the programs.",
    ],
  },
];

export const activities = [
  {
    title: "Founder, Tiger Detailing Auto Services",
    dates: "Apr 2026 to Jul 2026",
    text: "Co-ran a four-person initiative that detailed 12+ vehicles for free.",
  },
  {
    title: "Ivey 1299E / 1220 Case Competition",
    dates: "Mar 2026",
    text: "Analyzed financial and market data and presented a marketing strategy.",
  },
  {
    title: "Ontario DECA",
    dates: "2022 to 2025",
    text: "Three-time Provincials qualifier and two-time Region of Peel champion.",
  },
  {
    title: "High school soccer team",
    dates: "2022 to 2025",
    text: "Three-time team member and one-time ROPSSAA playoff semi-finalist.",
  },
  {
    title: "Ontario Scholar",
    dates: "High school",
    text: "Graduated with a 4.0 high school GPA. HSA club representative in 2023.",
  },
];

export const projects = [
  {
    id: "nova",
    node: { name: "Nova", x: 50, y: 6 },
    title: "Nova",
    kind: "Voice assistant",
    dates: "Dec 2026",
    summary:
      "A Windows app and Chrome extension for seniors and people with arthritis or limited dexterity. The app wakes to \"Hey Nova\" to open apps and take dictation. The extension reads pages aloud and clicks numbered links by voice.",
    points: [
      "Speech is recognised offline in the Windows app, even while it is minimized.",
      "Buttons are at least 60px tall, with optional hover-to-click.",
    ],
    results: [
      { value: "103", label: "voice commands, 41 in Windows and 62 in Chrome" },
      { value: "245", label: "automated tests passed, 27 of them in real Chrome" },
      { value: "86 of 100", label: "spoken requests done correctly in quiet audio with computer-made voices" },
    ],
    languages: ["C#", "JavaScript", "HTML", "CSS"],
    software: [".NET", "WPF", "Chrome Extensions"],
    aiAssisted: true,
    note: "The Windows app is shown running under Wine on Linux. It has not been tested on a Windows PC yet.",
    gallery: novaGallery,
    ratio: "1440 / 1000",
    repo: `${repoRoot}/nova`,
    featured: true,
  },
  {
    id: "hopscotch",
    node: { name: "Hopscotch", x: 79, y: 14 },
    title: "Hopscotch",
    kind: "News search engine",
    dates: "Dec 2026",
    summary:
      "Searches 122,220 news articles by meaning, by keywords, or both together, and shows the path it took to each answer.",
    points: [
      "The vector index is written from scratch in C++.",
      "The 23.4M-parameter text model is trained in NumPy, with no machine learning library.",
    ],
    results: [
      { value: "31x", label: "faster than exact search" },
      { value: "97.8%", label: "recall kept by the index" },
      { value: "60.5%", label: "of test headlines found in the top 10, up from 55.0% with keywords alone" },
    ],
    languages: ["Python", "C++", "JavaScript", "HTML", "CSS"],
    software: ["FastAPI", "NumPy", "Docker"],
    aiAssisted: true,
    note: "Uses the AG News dataset, for non-commercial use.",
    gallery: hopscotchGallery,
    ratio: "2040 / 1350",
    repo: `${repoRoot}/hopscotch`,
    featured: true,
  },
  {
    id: "logkv",
    node: { name: "LogKV", x: 90, y: 31 },
    title: "LogKV",
    kind: "Crash-safe key-value store",
    dates: "Dec 2026",
    summary:
      "A small database written in C that keeps its data when the program is killed in the middle of a write.",
    points: [
      "Uses an append-only log, an in-memory hash index, checksums and atomic compaction.",
    ],
    results: [
      { value: "15 of 15", label: "tests passed, also with memory-error checks" },
      { value: "0", label: "confirmed writes lost across 100 forced kills" },
    ],
    languages: ["C"],
    software: ["POSIX", "Make"],
    aiAssisted: true,
    demo: true,
    repo: `${repoRoot}/logkv`,
    featured: true,
  },
  {
    id: "taskflow",
    node: { name: "TaskFlow", x: 21, y: 14 },
    title: "TaskFlow",
    kind: "Project management app",
    dates: "Oct 2026",
    summary:
      "A planner with workspaces, drag-and-drop Kanban boards, comments and activity tracking.",
    points: [
      "Secured accounts with JWT and bcrypt, and built REST APIs for CRUD, search, filtering and sorting.",
    ],
    languages: ["JavaScript", "SQL", "HTML", "CSS"],
    software: ["React", "Node.js", "Express.js", "MySQL", "dnd-kit"],
    gallery: taskflowGallery,
    repo: `${links.github}/taskflow`,
  },
  {
    id: "tiger-detailing",
    node: { name: "Tiger Detailing", x: 15, y: 31 },
    title: "Tiger Detailing",
    kind: "Car detailing booking platform",
    dates: "Jul 2026",
    summary:
      "Lets elderly clients choose from 3 service tiers and book, reschedule or cancel free car detailing from home.",
    points: [
      "Implemented booking validation and all 4 CRUD operations in a REST API.",
    ],
    languages: ["JavaScript", "SQL", "HTML", "CSS"],
    software: ["React", "Node.js", "Express.js", "MySQL"],
    gallery: tigerGallery,
    repo: `${links.github}/tiger-detailing-booking-platform`,
  },
  {
    id: "light-pollution",
    node: { name: "Light Sensor", x: 86, y: 50 },
    title: "Light Pollution Measuring Device",
    kind: "Team engineering project",
    dates: "Jan 2026 to Apr 2026",
    summary:
      "An Arduino device that logs ambient-light readings to an SD card. Our team presented it at an engineering design showcase.",
    points: [
      "I helped develop the circuit, the electrical schematic and the system diagram.",
    ],
    languages: ["C++"],
    software: ["Arduino"],
    gallery: lightGallery,
  },
  {
    id: "ventilation-fan",
    node: { name: "Fan CAD", x: 12, y: 50 },
    title: "Ventilation Fan",
    kind: "Engineering 1050 CAD project",
    dates: "Oct 2025 to Nov 2025",
    summary:
      "A working fan assembly modelled in Onshape, with blades, hub, housing and supports.",
    points: ["Refined the parts for airflow, simple structure and easy assembly."],
    languages: [],
    software: ["Onshape"],
    gallery: fanGallery,
  },
];

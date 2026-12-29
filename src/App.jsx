import { useEffect, useState } from "react";
import {
  activities,
  experience,
  languages,
  links,
  projects,
  sections,
  skills,
} from "./data";
import Experience from "./Experience";
import LanguageButtons from "./LanguageButtons";
import LanguagePicker from "./LanguagePicker";
import Lightbox from "./Lightbox";
import Project from "./Project";

function initialTheme() {
  try {
    const saved = localStorage.getItem("theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Storage can be blocked. Fall back to the system setting.
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/* The section crossing the upper part of the screen, for the menu. */
function useCurrentSection() {
  const [current, setCurrent] = useState(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setCurrent(entry.target.id);
        }
      },
      { rootMargin: "-30% 0px -65% 0px" }
    );
    for (const { id } of sections) {
      observer.observe(document.getElementById(id));
    }
    return () => observer.disconnect();
  }, []);

  return current;
}

function App() {
  const [theme, setTheme] = useState(initialTheme);
  const [language, setLanguage] = useState("JavaScript");
  const [openJobs, setOpenJobs] = useState([experience[0].id]);
  const [zoomed, setZoomed] = useState(null);
  const [copied, setCopied] = useState(false);
  const current = useCurrentSection();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      localStorage.setItem("theme", next);
    } catch {
      // The choice still applies until the page is closed.
    }
  }

  function toggleJob(id) {
    setOpenJobs((open) =>
      open.includes(id) ? open.filter((job) => job !== id) : [...open, id]
    );
  }

  // Other jobs stay open, so the page does not shift under the jump.
  function openMatch(id) {
    setOpenJobs((open) => (open.includes(id) ? open : [...open, id]));
  }

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(links.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.location.href = `mailto:${links.email}`;
    }
  }

  const shared = { language, onPick: setLanguage };
  const featured = projects.filter((project) => project.featured);
  const others = projects.filter((project) => !project.featured);

  return (
    <>
      <a className="skip" href="#about">
        Skip to content
      </a>

      <header className="bar">
        <div className="wrap">
          <a className="bar-name" href="#top">
            Harishan Arunkannan
          </a>
          <nav aria-label="Sections">
            {sections.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                aria-current={current === section.id ? "true" : undefined}
              >
                {section.label}
              </a>
            ))}
          </nav>
          <button type="button" className="theme" onClick={toggleTheme}>
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </button>
        </div>
      </header>

      <main>
        <section className="hero" id="top">
          <div className="wrap">
            <div className="hero-text">
              <h1>
                Harishan <span>Arunkannan</span>
              </h1>
              <p>
                I'm a Software Engineering student at Western University. I
                build web apps, search tools and software that is easier for
                people to use.
              </p>
              <div className="hero-links">
                <a className="button" href={links.resume} target="_blank" rel="noopener noreferrer">
                  Resume
                </a>
                <a href={links.github} target="_blank" rel="noopener noreferrer">
                  GitHub
                </a>
                <a href={links.linkedin} target="_blank" rel="noopener noreferrer">
                  LinkedIn
                </a>
              </div>
            </div>
            <LanguagePicker {...shared} onOpen={openMatch} />
          </div>
        </section>

        <section id="about" className="wrap split">
          <h2>About</h2>
          <div className="about">
            <p>
              I enjoy working across both software and hardware, learning new
              technologies, and turning ideas into things people can use.
            </p>
            <dl>
              <div>
                <dt>Studying</dt>
                <dd>
                  Bachelor of Engineering Science, Software Engineering, at
                  Western University in London, Ontario
                </dd>
              </div>
              <div>
                <dt>Graduating</dt>
                <dd>Expected 2029</dd>
              </div>
              <div>
                <dt>Engineering GPA</dt>
                <dd>2.7</dd>
              </div>
              <div>
                <dt>Based in</dt>
                <dd>Brampton, Ontario</dd>
              </div>
            </dl>
          </div>
        </section>

        <section id="experience" className="wrap split">
          <h2>Experience</h2>
          <div>
            <Experience openJobs={openJobs} onToggle={toggleJob} {...shared} />
            <h3 className="subhead">Activities and awards</h3>
            <ul className="activities">
              {activities.map((activity) => (
                <li key={activity.title}>
                  <h4>{activity.title}</h4>
                  <span>{activity.dates}</span>
                  <p>{activity.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="skills" className="wrap split">
          <h2>Skills</h2>
          <dl className="skills">
            <div>
              <dt>Languages</dt>
              <dd>
                <LanguageButtons names={languages} {...shared} />
              </dd>
            </div>
            {skills.map((group) => (
              <div key={group.title}>
                <dt>{group.title}</dt>
                <dd>{group.items.join(", ")}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="projects" className="wrap">
          <h2>Projects</h2>
          {featured.map((project) => (
            <Project key={project.id} project={project} onZoom={setZoomed} {...shared} />
          ))}
          <div className="project-grid">
            {others.map((project) => (
              <Project key={project.id} project={project} onZoom={setZoomed} {...shared} />
            ))}
          </div>
        </section>
      </main>

      <footer id="contact">
        <div className="wrap">
          <h2>Get in touch</h2>
          <p>
            I'm looking for new opportunities and happy to talk about any of
            these projects.
          </p>
          <a className="email" href={`mailto:${links.email}`}>
            {links.email}
          </a>
          <div className="hero-links">
            <button type="button" className="button" onClick={copyEmail}>
              {copied ? "Copied" : "Copy email"}
            </button>
            <a href={links.resume} target="_blank" rel="noopener noreferrer">
              Resume
            </a>
            <a href={links.github} target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
            <a href={links.linkedin} target="_blank" rel="noopener noreferrer">
              LinkedIn
            </a>
          </div>
        </div>
      </footer>

      {zoomed && (
        <Lightbox
          {...zoomed}
          onMove={(index) => setZoomed({ ...zoomed, index })}
          onClose={() => setZoomed(null)}
        />
      )}
    </>
  );
}

export default App;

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
import Core from "./Core";
import Experience from "./Experience";
import LanguageButtons from "./LanguageButtons";
import Lightbox from "./Lightbox";
import Project from "./Project";
import Typing from "./Typing";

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
  const [language, setLanguage] = useState("JavaScript");
  const [openJobs, setOpenJobs] = useState([experience[0].id]);
  const [zoomed, setZoomed] = useState(null);
  const [copied, setCopied] = useState(false);
  const current = useCurrentSection();

  // Lets the glow on the page and on panels follow the pointer.
  useEffect(() => {
    function follow(event) {
      if (event.pointerType !== "mouse") return;
      const root = document.documentElement.style;
      root.setProperty("--x", `${event.clientX}px`);
      root.setProperty("--y", `${event.clientY}px`);
      const panel = event.target.closest?.(".panel");
      if (panel) {
        const box = panel.getBoundingClientRect();
        panel.style.setProperty("--px", `${event.clientX - box.left}px`);
        panel.style.setProperty("--py", `${event.clientY - box.top}px`);
      }
    }
    window.addEventListener("pointermove", follow, { passive: true });
    return () => window.removeEventListener("pointermove", follow);
  }, []);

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
      <div className="backdrop" aria-hidden="true"></div>

      <header className="bar">
        <div className="wrap">
          <a className="bar-name" href="#top" aria-label="Harishan Arunkannan, top of page">
            <b>HA</b>
            <span>HARISHAN</span>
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
          <a className="bar-resume" href={links.resume} target="_blank" rel="noopener noreferrer">
            Resume
          </a>
        </div>
      </header>

      <main>
        <section className="hero wrap" id="top">
          <div className="hero-text">
            <p className="status">
              <i aria-hidden="true"></i>
              SYSTEM ONLINE <span>~/harishan_arunkannan</span>
            </p>
            <h1>
              Harishan <span>Arunkannan</span>
            </h1>
            <Typing />
            <p className="intro">
              Software Engineering student at Western University. I build
              practical software and engineering projects that combine
              creativity, problem solving and real-world impact.
            </p>
            <div className="actions">
              <a className="button" href="#projects">
                See my projects
              </a>
              <a className="button plain" href={links.github} target="_blank" rel="noopener noreferrer">
                GitHub
              </a>
              <a className="button plain" href={links.linkedin} target="_blank" rel="noopener noreferrer">
                LinkedIn
              </a>
            </div>
            <p className="pick" id="pick-label">
              Pick a language to see where I've used it
            </p>
            <div className="tiles" role="group" aria-labelledby="pick-label">
              <LanguageButtons names={languages} {...shared} />
            </div>
          </div>
          <Core language={language} onOpen={openMatch} />
        </section>

        <section id="about" className="wrap">
          <p className="label">01 / About</p>
          <h2>
            Who <span>I Am</span>
          </h2>
          <div className="about">
            <p>
              I'm Harishan, a Software Engineering student. I enjoy working
              across both software and hardware, learning new technologies, and
              turning ideas into projects that work.
            </p>
            <dl>
              <div className="panel">
                <dt>Studying</dt>
                <dd>Software Engineering, BESc</dd>
                <dd>Western University, London, Ontario</dd>
              </div>
              <div className="panel">
                <dt>Graduating</dt>
                <dd>2029</dd>
                <dd>Expected</dd>
              </div>
              <div className="panel">
                <dt>Engineering GPA</dt>
                <dd>2.7</dd>
              </div>
              <div className="panel">
                <dt>Based in</dt>
                <dd>Brampton</dd>
                <dd>Ontario</dd>
              </div>
            </dl>
          </div>
        </section>

        <section id="experience" className="wrap">
          <p className="label">02 / Experience</p>
          <h2>
            Experience & <span>Leadership</span>
          </h2>
          <Experience openJobs={openJobs} onToggle={toggleJob} {...shared} />
          <h3 className="subhead">Activities and awards</h3>
          <ul className="activities">
            {activities.map((activity) => (
              <li key={activity.title} className="panel">
                <span>{activity.dates}</span>
                <h4>{activity.title}</h4>
                <p>{activity.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="skills" className="wrap">
          <p className="label">03 / Skills</p>
          <h2>
            Technical <span>Systems</span>
          </h2>
          <div className="skills">
            <div className="panel">
              <h3>Languages</h3>
              <div className="tiles">
                <LanguageButtons names={languages} {...shared} />
              </div>
            </div>
            {skills.map((group) => (
              <div className="panel" key={group.title}>
                <h3>{group.title}</h3>
                <ul>
                  {group.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section id="projects" className="wrap">
          <p className="label">04 / Projects</p>
          <h2>
            Selected <span>Engineering Builds</span>
          </h2>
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

      <footer id="contact" className="wrap">
        <p className="label">05 / Contact</p>
        <h2>
          Let's Build <span>Something</span>
        </h2>
        <p>
          I'm looking for new opportunities and happy to talk about any of these
          projects.
        </p>
        <a className="email" href={`mailto:${links.email}`}>
          {links.email}
        </a>
        <div className="actions">
          <button type="button" className="button" onClick={copyEmail}>
            {copied ? "Copied" : "Copy email"}
          </button>
          <a className="button plain" href={links.resume} target="_blank" rel="noopener noreferrer">
            Resume
          </a>
          <a className="button plain" href={links.github} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
          <a className="button plain" href={links.linkedin} target="_blank" rel="noopener noreferrer">
            LinkedIn
          </a>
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

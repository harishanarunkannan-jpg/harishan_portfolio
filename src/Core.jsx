import { useRef } from "react";
import { experience, projects } from "./data";

const nodes = [
  ...projects.map((item) => ({ ...item, type: "project" })),
  ...experience.map((item) => ({ ...item, type: "job" })),
];

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

/* The HA core, wired to every project and job. Beams run to the ones that
   used the picked language. */
function Core({ language, onOpen }) {
  const core = useRef(null);
  const matches = nodes.filter((node) => node.languages.includes(language));
  const count = (type) => matches.filter((node) => node.type === type).length;

  function tilt(event) {
    if (event.pointerType !== "mouse") return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    core.current.style.transform = `rotateX(${-y * 9}deg) rotateY(${x * 9}deg)`;
  }

  return (
    <div
      className="core-area"
      onPointerMove={tilt}
      onPointerLeave={() => {
        core.current.style.transform = "";
      }}
    >
      <div className="core" ref={core}>
        <div className="ring ring-one" aria-hidden="true"></div>
        <div className="ring ring-two" aria-hidden="true"></div>

        <svg viewBox="0 0 100 100" aria-hidden="true">
          {nodes.map(({ id, node, languages }) => (
            <line
              key={id}
              className={languages.includes(language) ? "beam on" : "beam"}
              x1="50"
              y1="50"
              x2={node.x}
              y2={node.y}
            />
          ))}
        </svg>

        <div className="badge" aria-hidden="true">
          <strong>HA</strong>
          <span>{language}</span>
        </div>

        {nodes.map(({ id, node, type, languages }) => (
          <a
            key={id}
            href={`#${id}`}
            className={`node to-${type} ${languages.includes(language) ? "on" : ""}`}
            style={{ left: `${node.x}%`, top: `${node.y}%` }}
            onClick={() => onOpen(id)}
          >
            {node.name}
          </a>
        ))}
      </div>

      <p className="core-count" role="status">
        <b>{language}</b> used in {plural(count("project"), "project")} and{" "}
        {plural(count("job"), "job")}
      </p>
    </div>
  );
}

export default Core;

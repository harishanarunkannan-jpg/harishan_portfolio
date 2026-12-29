import { useState } from "react";
import LogDemo from "./LogDemo";
import Stack from "./Stack";

function Gallery({ project, onZoom }) {
  const [index, setIndex] = useState(0);
  const { gallery, title } = project;
  const image = gallery[index];

  return (
    <figure className="gallery">
      <button
        type="button"
        className="gallery-main"
        style={{ "--ratio": project.ratio }}
        aria-label={`Enlarge: ${title}, ${image.label}`}
        onClick={() => onZoom({ project, index })}
      >
        <img src={image.image} alt={`${title}: ${image.label}`} loading="lazy" />
      </button>
      {gallery.length > 1 && (
        <div className="thumbs">
          {gallery.map((item, i) => (
            <button
              key={item.id}
              type="button"
              aria-label={`Show ${item.label}`}
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
            >
              <img src={item.image} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      <figcaption>
        {image.label}
        {project.note && <span>{project.note}</span>}
      </figcaption>
    </figure>
  );
}

function Project({ project, language, onPick, onZoom }) {
  return (
    <article
      id={project.id}
      className={project.featured ? "project featured" : "project"}
    >
      {project.demo ? (
        <LogDemo />
      ) : (
        <Gallery project={project} onZoom={onZoom} />
      )}

      <div className="project-text">
        <h3>{project.title}</h3>
        <p className="project-kind">
          {project.kind}, {project.dates}
        </p>
        <p>{project.summary}</p>
        <ul>
          {project.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>

        {project.results && (
          <dl className="results">
            {project.results.map((result) => (
              <div key={result.label}>
                <dt>{result.label}</dt>
                <dd>{result.value}</dd>
              </div>
            ))}
          </dl>
        )}

        <Stack item={project} language={language} onPick={onPick} />

        {(project.repo || project.aiAssisted) && (
          <p className="project-foot">
            {project.repo && (
              <a href={project.repo} target="_blank" rel="noopener noreferrer">
                View the code
              </a>
            )}
            {project.aiAssisted && <span>AI-assisted development</span>}
          </p>
        )}
      </div>
    </article>
  );
}

export default Project;

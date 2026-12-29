import { useState } from "react";

/* Media slot for projects that have screenshots. */
function ProjectGallery({ project, onOpenGallery }) {
  const [activeImage, setActiveImage] = useState(0);
  const { gallery, title, layout } = project;
  const selected = gallery[activeImage];
  const isContained = layout === "contain";

  return (
    <>
      <div
        className={`featured-image-wrapper ${
          isContained ? "light-image-wrapper" : ""
        }`}
      >
        <img
          key={selected.id}
          src={selected.image}
          alt={`${title} ${selected.label}`}
          className={`featured-project-image ${
            isContained ? "light-project-image" : ""
          }`}
          onClick={() => onOpenGallery(gallery, activeImage, title)}
          style={{ cursor: "zoom-in" }}
        />

        <div className="image-status">
          <span></span>
          {selected.label}
        </div>
      </div>

      <div
        className={`project-gallery ${
          gallery.length === 6 ? "tiger-gallery" : "light-gallery"
        }`}
      >
        {gallery.map((item, index) => (
          <button
            type="button"
            key={item.id}
            className={`gallery-thumbnail ${
              activeImage === index ? "active" : ""
            }`}
            onClick={() => {
              setActiveImage(index);
              onOpenGallery(gallery, index, title);
            }}
          >
            <img
              src={item.image}
              alt={item.label}
              style={{ cursor: "zoom-in" }}
            />
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/* Measured results: fills the media slot, or sits compactly under a gallery. */
function ProjectMetrics({ metrics, compact }) {
  return (
    <dl className={`project-metrics ${compact ? "compact" : ""}`}>
      {metrics.map((metric) => (
        <div key={metric.label}>
          <dt>{metric.label}</dt>
          <dd>{metric.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function FeaturedProject({
  project,
  onOpenGallery,
  onCardMove,
  onCardLeave,
}) {
  return (
    <div
      className="featured-project interactive-card reveal"
      onMouseMove={onCardMove}
      onMouseLeave={onCardLeave}
    >
      <div className="featured-project-media">
        {project.gallery && (
          <ProjectGallery
            project={project}
            onOpenGallery={onOpenGallery}
          />
        )}

        {project.galleryNote && (
          <p className="gallery-note">{project.galleryNote}</p>
        )}

        {project.metrics && (
          <ProjectMetrics
            metrics={project.metrics}
            compact={Boolean(project.gallery)}
          />
        )}
      </div>

      <div className="featured-info">
        <div className="project-topline">
          <span className="project-number">{project.id}</span>
          <span className="project-category">{project.category}</span>
          <span className="project-date">{project.date}</span>
        </div>

        <h3>{project.title}</h3>

        <p className="project-description">{project.description}</p>
        <p className="project-secondary">{project.secondary}</p>

        {project.contribution && (
          <div className="project-contribution">
            <span>MY CONTRIBUTION //</span>
            <p>{project.contribution}</p>
          </div>
        )}

        {project.presentation && (
          <div className="client-presentation-box">
            <div className="client-presentation-top">
              <span className="client-dot"></span>
              CLIENT PRESENTATION
            </div>
            <p>{project.presentation}</p>
          </div>
        )}

        <p className="language-line">
          <span>LANGUAGES //</span>
          {project.languages.join(", ")}
        </p>

        <div className="project-stack">
          {project.stack.map((tech) => (
            <span key={tech}>{tech}</span>
          ))}
        </div>

        {project.repo && (
          <div className="project-actions">
            <a
              href={project.repo}
              target="_blank"
              rel="noopener noreferrer"
              className="project-link primary-project-link"
            >
              View Repository →
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

export default FeaturedProject;

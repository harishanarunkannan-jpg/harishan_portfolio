import { experience } from "./data";
import Stack from "./Stack";

function Experience({ openJobs, onToggle, language, onPick }) {
  return (
    <ul className="jobs">
      {experience.map((job) => {
        const open = openJobs.includes(job.id);

        return (
          <li key={job.id} id={job.id} className={open ? "job panel open" : "job panel"}>
            <h3>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`${job.id}-details`}
                onClick={() => onToggle(job.id)}
              >
                <span className="job-role">{job.role}</span>
                <span className="job-org">{job.org}</span>
                <span className="job-dates">{job.dates}</span>
                <span className="job-sign" aria-hidden="true"></span>
              </button>
            </h3>
            <div className="job-details" id={`${job.id}-details`} inert={!open}>
              <div>
                <div className="job-body">
                  <ul>
                    {job.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                  <Stack item={job} language={language} onPick={onPick} />
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default Experience;

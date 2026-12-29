import { experience, languages, projects } from "./data";
import LanguageButtons from "./LanguageButtons";

const uses = (language) => (item) => item.languages.includes(language);

function Matches({ title, items, onOpen }) {
  if (items.length === 0) return null;

  return (
    <div>
      <h3>{title}</h3>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <a href={`#${item.id}`} onClick={() => onOpen(item.id)}>
              {item.org ?? item.title}
            </a>
            <span>{item.role ?? item.kind}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* Pick a language and see every job and project that used it. */
function LanguagePicker({ language, onPick, onOpen }) {
  return (
    <div className="picker">
      <p id="picker-label">Pick a language to see where I've used it.</p>
      <div className="picker-options" role="group" aria-labelledby="picker-label">
        <LanguageButtons names={languages} language={language} onPick={onPick} />
      </div>
      <div className="picker-results" aria-live="polite" key={language}>
        <Matches title="Projects" items={projects.filter(uses(language))} onOpen={onOpen} />
        <Matches title="Experience" items={experience.filter(uses(language))} onOpen={onOpen} />
      </div>
    </div>
  );
}

export default LanguagePicker;

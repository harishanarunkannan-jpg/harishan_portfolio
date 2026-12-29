import LanguageButtons from "./LanguageButtons";

/* The languages and software behind a job or project. */
function Stack({ item, language, onPick }) {
  return (
    <dl className="stack">
      {item.languages.length > 0 && (
        <div>
          <dt>Languages</dt>
          <dd>
            <LanguageButtons
              names={item.languages}
              language={language}
              onPick={onPick}
            />
          </dd>
        </div>
      )}
      {item.software && (
        <div>
          <dt>Software</dt>
          <dd>{item.software.join(", ")}</dd>
        </div>
      )}
    </dl>
  );
}

export default Stack;

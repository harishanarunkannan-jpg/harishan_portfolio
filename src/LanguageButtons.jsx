/* Language names that highlight everywhere on the page when picked. */
function LanguageButtons({ names, language, onPick }) {
  return names.map((name) => (
    <button
      key={name}
      type="button"
      className="lang"
      aria-pressed={language === name}
      onClick={() => onPick(name)}
    >
      {name}
    </button>
  ));
}

export default LanguageButtons;

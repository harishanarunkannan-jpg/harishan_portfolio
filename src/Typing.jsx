import { useEffect, useState } from "react";

const phrases = [
  "Full-stack developer",
  "Software engineering student",
  "Engineering builder",
  "Problem solver",
];

const still = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Types and deletes each phrase in turn. Screen readers get plain text. */
function Typing() {
  const [{ phrase, length, deleting }, setState] = useState(() => ({
    phrase: 0,
    length: still() ? phrases[0].length : 0,
    deleting: false,
  }));
  const text = phrases[phrase];

  useEffect(() => {
    if (still()) return;

    const full = length === text.length;
    const delay = full && !deleting ? 1600 : deleting ? 30 : 65;
    const timer = setTimeout(() => {
      if (!deleting) {
        setState({ phrase, length: full ? length : length + 1, deleting: full });
      } else if (length > 0) {
        setState({ phrase, length: length - 1, deleting: true });
      } else {
        setState({
          phrase: (phrase + 1) % phrases.length,
          length: 0,
          deleting: false,
        });
      }
    }, delay);

    return () => clearTimeout(timer);
  }, [phrase, length, deleting, text]);

  return (
    <p className="typing">
      <span className="sr-only">{phrases.join(", ")}</span>
      <span aria-hidden="true">
        <i>&gt;</i> {text.slice(0, length)}
        <b></b>
      </span>
    </p>
  );
}

export default Typing;

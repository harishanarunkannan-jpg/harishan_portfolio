import { useState } from "react";

const start = [
  { id: 1, key: "city", value: "London" },
  { id: 2, key: "course", value: "SE2202" },
  { id: 3, key: "city", value: "Brampton" },
];

const suggestions = [
  ["city", "Toronto"],
  ["course", "MATH2151"],
  ["team", "Tiger"],
  ["city", "London"],
];

/* The newest finished record for each key, as LogKV's index would hold it. */
function buildIndex(log) {
  const index = new Map();
  for (const record of log) {
    if (!record.torn) index.set(record.key, record);
  }
  return index;
}

/* A small in-browser model of LogKV's log. The real program is in C. */
function LogDemo() {
  const [log, setLog] = useState(start);
  const [nextId, setNextId] = useState(4);
  const [turn, setTurn] = useState(0);
  const [draft, setDraft] = useState({
    key: suggestions[0][0],
    value: suggestions[0][1],
  });
  const [message, setMessage] = useState(
    "Each save is added to the end. Older values are crossed out."
  );

  const crashed = log.some((record) => record.torn);
  const index = buildIndex(log);
  const isStale = (record) =>
    !record.torn && index.get(record.key).id !== record.id;
  const ready = draft.key.trim() !== "" && draft.value.trim() !== "";

  function append(torn) {
    const key = draft.key.trim();
    const value = draft.value.trim();
    setLog([...log, { id: nextId, key, value, torn }]);
    setNextId(nextId + 1);

    if (torn) {
      setMessage("Killed mid-write. The last record is only half there.");
      return;
    }

    const [k, v] = suggestions[(turn + 1) % suggestions.length];
    setTurn(turn + 1);
    setDraft({ key: k, value: v });
    setMessage(`Saved ${key}. Nothing already in the file was changed.`);
  }

  function reopen() {
    setLog(log.filter((record) => !record.torn));
    setMessage("Reopened. The half-written record is gone and every finished save is still here.");
  }

  function compact() {
    const removed = log.filter(isStale).length;
    setLog(log.filter((record) => !isStale(record)));
    setMessage(
      removed === 0
        ? "Nothing to clean up. Every record is current."
        : `Compacted. ${removed} old ${removed === 1 ? "record" : "records"} removed.`
    );
  }

  return (
    <div className="demo">
      <div className="demo-bar">
        <span aria-hidden="true"></span>
        <h4>logkv demo.db</h4>
      </div>
      <p>Try to break it. Save something, then kill it mid-write.</p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !crashed) append(false);
        }}
      >
        <label>
          Key
          <input
            value={draft.key}
            maxLength={12}
            disabled={crashed}
            onChange={(event) => setDraft({ ...draft, key: event.target.value })}
          />
        </label>
        <label>
          Value
          <input
            value={draft.value}
            maxLength={12}
            disabled={crashed}
            onChange={(event) => setDraft({ ...draft, value: event.target.value })}
          />
        </label>
        <button type="submit" className="button" disabled={crashed || !ready}>
          Save
        </button>
      </form>

      <ol className="log" aria-label="Records in the log file">
        {log.map((record) => (
          <li
            key={record.id}
            className={record.torn ? "torn" : isStale(record) ? "stale" : ""}
          >
            <span>{record.key}</span>
            {record.torn
              ? record.value.slice(0, Math.ceil(record.value.length / 2))
              : record.value}
          </li>
        ))}
      </ol>

      <p className="demo-message" role="status">
        {message}
      </p>

      <div className="demo-actions">
        {crashed ? (
          <button type="button" className="button" onClick={reopen}>
            Reopen the store
          </button>
        ) : (
          <>
            <button
              type="button"
              className="button plain"
              disabled={!ready}
              onClick={() => append(true)}
            >
              Kill it mid-write
            </button>
            <button type="button" className="button plain" onClick={compact}>
              Compact
            </button>
          </>
        )}
      </div>

      <p className="demo-note">
        A simplified model running in your browser. The real program is in C.
      </p>
    </div>
  );
}

export default LogDemo;

import { useEffect, useRef } from "react";

/* Full-screen image viewer. The dialog element handles Escape and focus. */
function Lightbox({ project, index, onMove, onClose }) {
  const dialog = useRef(null);
  const { gallery, title } = project;
  const image = gallery[index];
  const many = gallery.length > 1;

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  const move = (step) =>
    onMove((index + step + gallery.length) % gallery.length);

  return (
    <dialog
      ref={dialog}
      className="lightbox"
      aria-label={`${title} images`}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialog.current.close();
      }}
      onKeyDown={(event) => {
        if (!many) return;
        if (event.key === "ArrowLeft") move(-1);
        if (event.key === "ArrowRight") move(1);
      }}
    >
      <img src={image.image} alt={`${title}: ${image.label}`} />
      <div className="lightbox-bar">
        <p>
          {title}: {image.label}
          {many && ` (${index + 1} of ${gallery.length})`}
        </p>
        {many && (
          <>
            <button type="button" onClick={() => move(-1)}>
              Previous
            </button>
            <button type="button" onClick={() => move(1)}>
              Next
            </button>
          </>
        )}
        <button type="button" onClick={() => dialog.current.close()}>
          Close
        </button>
      </div>
    </dialog>
  );
}

export default Lightbox;

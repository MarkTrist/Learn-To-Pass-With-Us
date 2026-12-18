/**
 * Brand wordmark: "Learn To Pass With Us" with the L styled as a
 * red L plate and the P as a green P plate (white badge, bold
 * coloured letter), as Mark asked on 2026-12-18.
 * Accessible: the whole wordmark is labelled, plates aria-hidden.
 */
export default function BrandName() {
  return (
    <span className="brand-name" role="img" aria-label="Learn To Pass With Us">
      <span aria-hidden="true">
        <span className="plate plate-l">L</span>earn To{" "}
        <span className="plate plate-p">P</span>ass With Us
      </span>
    </span>
  );
}

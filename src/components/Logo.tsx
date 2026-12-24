import logo from '@/assets/regby-logo.svg';
import { REGBY_SITE_URL } from '@/config/regby';

/** The ReGBY wordmark as the page heading, linking back to the project site.
 *  A new tab keeps the signed-in session here. Imported rather than in
 *  `public/` so the build hashes it and the year-long svg cache never serves
 *  a stale one. */
export function Logo() {
  return (
    <h1 className="brand-logo">
      <a href={REGBY_SITE_URL} target="_blank" rel="noopener noreferrer">
        <img src={logo} alt="ReGBY" />
      </a>
    </h1>
  );
}

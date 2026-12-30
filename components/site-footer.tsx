import { CpdlEmblem } from "@/components/cpdl-emblem";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div className="footer-brand">
          <CpdlEmblem className="footer-mark" />
          <span>CPDL Sundry Portal</span>
        </div>
        <p className="footer-meta">
          Chandigarh Power Distribution Limited
        </p>
      </div>
    </footer>
  );
}

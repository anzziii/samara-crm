import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, Clock3 } from "lucide-react";

export type ActionItem = {
  id: string;
  title: string;
  detail: string;
  href: string;
  action: string;
  tone: "urgent" | "warning" | "info";
};

export function ActionCenter({ items }: { items: ActionItem[] }) {
  return (
    <section className="panel action-center" aria-labelledby="action-center-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Needs attention</p>
          <h3 id="action-center-title">Action center</h3>
        </div>
        {items.length > 0 && <span className="action-count">{items.length}</span>}
      </div>
      {items.length ? (
        <div className="action-center-list">
          {items.map((item) => (
            <Link key={item.id} href={item.href} className={`action-center-item action-${item.tone}`}>
              <span className="action-center-icon" aria-hidden="true">
                {item.tone === "urgent" ? <AlertTriangle size={19} /> : <Clock3 size={19} />}
              </span>
              <span>
                <strong>{item.title}</strong>
                <small>{item.detail}</small>
              </span>
              <b>{item.action}<ArrowRight size={15} /></b>
            </Link>
          ))}
        </div>
      ) : (
        <div className="action-center-clear">
          <CheckCircle2 size={24} />
          <span><strong>Everything is on track</strong><small>No urgent operational actions right now.</small></span>
        </div>
      )}
    </section>
  );
}

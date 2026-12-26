import {
  Check,
  ChefHat,
  Store,
  Bike,
  House,
  MapPin,
  ReceiptText,
  Clock3,
  CircleX,
} from "lucide-react";
import { arrivalTime } from "@/commerce/arrival";
const steps = [
  {
    key: "PLACED",
    name: "Placed",
    Icon: ReceiptText,
    detail: "Waiting for the restaurant to accept your order.",
  },
  {
    key: "ACCEPTED",
    name: "Accepted",
    Icon: Store,
    detail: "The restaurant has confirmed your order.",
  },
  {
    key: "PREPARING",
    name: "Preparing",
    Icon: ChefHat,
    detail: "The kitchen is preparing your meal.",
  },
  {
    key: "OUT_FOR_DELIVERY",
    name: "On the way",
    Icon: Bike,
    detail: "Your meal is on its way to you.",
  },
  {
    key: "DELIVERED",
    name: "Delivered",
    Icon: House,
    detail: "Enjoy your meal!",
  },
];
export function Delivery({
  order,
  cancel,
  busy,
}: {
  order: any;
  cancel: () => void;
  busy: boolean;
}) {
  const step = steps.findIndex((x) => x.key === order.status);
  const cancelled = order.status === "CANCELLED",
    delivered = order.status === "DELIVERED",
    active = !cancelled && !delivered;
  const { receipt } = order;
  const minutes = Math.ceil(order.eta_seconds / 60);
  const StatusIcon = cancelled ? CircleX : delivered ? Check : Clock3;
  return (
    <section
      className={"delivery" + (cancelled ? " cancelled" : "")}
      aria-label="Delivery tracker"
    >
      <div className="eta-head">
        <div>
          <div className="eta-kicker">
            <StatusIcon size={16} />
            {active ? "Estimated arrival" : "Order update"}
          </div>
          <h2>
            {active ? (
              <>
                <time dateTime={order.estimated_delivery_at}>
                  {arrivalTime(order.estimated_delivery_at)}
                </time>{" "}
                <span>IST</span>
              </>
            ) : cancelled ? (
              "Order cancelled"
            ) : (
              "Delivered!"
            )}
          </h2>
          {active && (
            <div className="eta-left">
              {minutes > 0
                ? "About " + minutes + " min left"
                : "Arriving shortly"}
            </div>
          )}
        </div>
        {active ? (
          <div className="delivery-art" aria-hidden="true">
            <span />
            <Bike size={74} strokeWidth={1.6} />
            <MapPin size={32} fill="#ffda75" />
          </div>
        ) : (
          <StatusIcon size={46} />
        )}
      </div>
      {!cancelled && (
        <>
          <ol className="journey">
            {steps.map(({ key, name, Icon }, i) => (
              <li
                key={key}
                className={i <= step ? "passed" : ""}
                aria-current={i === step ? "step" : undefined}
              >
                <span>
                  {i < step ? <Check size={15} /> : <Icon size={16} />}
                </span>
                {name}
              </li>
            ))}
          </ol>
          <div role="status" className="delivery-note">
            {steps[step].detail}
          </div>
        </>
      )}
      <div className="receipt">
        <div className="row">
          <strong>{receipt.items[0]?.restaurant}</strong>
          <b>₹{receipt.total}</b>
        </div>
        <small>
          {receipt.items
            .map((item: any) => item.quantity + " × " + item.name)
            .join(" · ")}
        </small>
        <small>
          <MapPin size={14} />
          {receipt.destination || receipt.city}
        </small>
        <div className="row">
          <small>
            #{order.order_id.slice(0, 8).toUpperCase()} ·{" "}
            {arrivalTime(order.created)} IST
          </small>
          {!cancelled && step < 2 && (
            <button className="link" disabled={busy} onClick={cancel}>
              Cancel order
            </button>
          )}
        </div>
      </div>
      {active && (
        <small className="simulation">
          Demo delivery · Tracking runs faster than the estimate
        </small>
      )}
    </section>
  );
}

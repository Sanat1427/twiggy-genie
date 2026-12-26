export function arrivalTime(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  })
    .format(new Date(iso))
    .toUpperCase();
}
export function deliveryMessage(order: {
  status: string;
  estimated_delivery_at?: string;
  eta_seconds: number;
}) {
  if (order.status === "CANCELLED") return "Order cancelled.";
  if (order.status === "DELIVERED") return "Your order has been delivered.";
  if (!order.estimated_delivery_at) return "Your order is being tracked.";
  const min = Math.ceil(order.eta_seconds / 60);
  return min > 0
    ? "Estimated delivery by " +
        arrivalTime(order.estimated_delivery_at) +
        " IST (about " +
        min +
        " min)."
    : "Your order is due shortly.";
}

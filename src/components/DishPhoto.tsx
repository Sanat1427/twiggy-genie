export function dishImage(name: string) {
  return (
    "/dishes/" +
    name.split(" (")[0].toLowerCase().replaceAll(" ", "-") +
    ".webp"
  );
}
export function DishPhoto({
  name,
  small = false,
}: {
  name: string;
  small?: boolean;
}) {
  return (
    <img
      src={dishImage(name)}
      loading="lazy"
      className={small ? "dish-thumb" : "dish-photo"}
      width="300"
      height="300"
      alt={small ? "" : name + " (illustration)"}
    />
  );
}

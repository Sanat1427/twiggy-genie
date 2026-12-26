import { useState } from "react";
import { LocateFixed, MapPin, Check } from "lucide-react";
import { cities, locateCity } from "@/commerce/cities";

export function CityPicker({
  current,
  choose,
  busy,
}: {
  current: string;
  choose: (city: string, lat?: number, lng?: number) => void;
  busy: boolean;
}) {
  const [notice, setNotice] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [position, setPosition] = useState<GeolocationCoordinates>();
  function locate() {
    const fail = () => {
      setWaiting(false);
      setNotice("Location unavailable. Choose a delivery city below.");
    };
    if (!navigator.geolocation) return fail();
    setWaiting(true);
    setNotice("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setWaiting(false);
        const city = locateCity(coords.latitude, coords.longitude);
        if (!city)
          return setNotice(
            "Outside our delivery areas. Choose a supported destination below.",
          );
        setPosition(coords);
        setNotice(
          "Near " +
            city +
            " · Confirm to use your coordinates for delivery estimates.",
        );
      },
      fail,
      { timeout: 8000 },
    );
  }
  return (
    <>
      <p>
        Choose where you want food delivered to see local restaurants and menus.
      </p>
      <button
        className="primary"
        disabled={busy || waiting}
        onClick={() =>
          position
            ? choose(
                locateCity(position.latitude, position.longitude)!,
                position.latitude,
                position.longitude,
              )
            : locate()
        }
      >
        <LocateFixed size={18} />
        {waiting
          ? "Finding your city…"
          : position
            ? "Confirm " + locateCity(position.latitude, position.longitude)
            : "Use my location"}
      </button>
      {notice && <small role="status">{notice}</small>}
      <div className="city-grid">
        {Object.keys(cities).map((city) => (
          <button
            key={city}
            disabled={busy}
            aria-pressed={current === city}
            onClick={() => choose(city)}
          >
            <MapPin size={16} />
            {city}
            {current === city && <Check size={15} />}
          </button>
        ))}
      </div>
      <small>
        Choosing a city uses its centre for delivery estimates. GPS is optional.
      </small>
    </>
  );
}

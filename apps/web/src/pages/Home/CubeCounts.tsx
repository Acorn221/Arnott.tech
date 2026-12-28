import { useCubeCounts } from "@/components/RubiksCube/cube-counts";

const say = (count: number, one: string, many: string) =>
  `${count.toLocaleString("en-GB")} ${count === 1 ? one : many}`;

/** What everyone's done to the cube between them */
export const CubeCounts = () => {
  const counts = useCubeCounts();
  // Keeps its place until the server's told us, so nothing moves
  return (
    <p className="min-h-6 text-base tabular-nums text-quiet">
      {counts && (
        <span className="motion-safe:animate-fade-in">
          {say(counts.turns, "turn", "turns")}, {say(counts.solves, "solve", "solves")}
        </span>
      )}
    </p>
  );
};

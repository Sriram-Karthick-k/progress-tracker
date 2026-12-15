"use client";

import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";

type Slice = { name: string; value: number; color: string };

export function StatusDonut({
  data,
  centerLabel,
  centerSub,
}: {
  data: Slice[];
  centerLabel: string;
  centerSub: string;
}) {
  const total = data.reduce((a, d) => a + d.value, 0);
  return (
    <div className="relative h-[180px] w-[180px]">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={total ? data : [{ name: "none", value: 1, color: "#1e293b" }]}
            dataKey="value"
            innerRadius={62}
            outerRadius={84}
            startAngle={90}
            endAngle={-270}
            paddingAngle={total ? 2 : 0}
            stroke="none"
          >
            {(total ? data : [{ color: "#1e293b" }]).map((d, i) => (
              <Cell key={i} fill={(d as Slice).color} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="text-3xl font-extrabold text-white">{centerLabel}</div>
          <div className="text-[11px] uppercase tracking-wider text-slate-400">
            {centerSub}
          </div>
        </div>
      </div>
    </div>
  );
}

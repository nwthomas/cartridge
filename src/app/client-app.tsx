"use client";

import dynamic from "next/dynamic";

export const ClientApp = dynamic(() => import("../ui/App").then((m) => m.App), {
  ssr: false,
});

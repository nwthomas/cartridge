import { redirect } from "next/navigation";
import { loginCode } from "../../server/session";
import { LoginForm } from "./login-form";

export const metadata = { title: "Gamekid · Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (!loginCode()) redirect("/");
  const { next } = await searchParams;
  return <LoginForm next={next ?? "/"} />;
}

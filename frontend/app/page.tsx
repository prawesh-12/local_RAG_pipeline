import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export default function HomePage() {
  const token = cookies().get("findai_token")?.value;
  redirect(token ? "/dashboard" : "/login");
}

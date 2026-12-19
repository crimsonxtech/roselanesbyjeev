import "../dashboard/dashboard.css";
import { LoginForm } from "@/components/dashboard/login-form";
import { Landscape } from "@/components/dashboard/landscape";
import { Appearance, StudioName } from "@/components/dashboard/appearance";

import { dashboardMetadata } from "@/lib/dashboard-metadata";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ studio?: string }> }) {
  return dashboardMetadata((await searchParams).studio, "Sign in");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ studio?: string }> }) {
  const petal = (await searchParams).studio === "petalstories";
  return (
    <main data-dashboard data-brand={petal ? "petal" : "rose"} className="sign-in">
      <div className="login-art">
        <Landscape />
        <StudioName petal={petal} />
        <div className="art-caption">
          <span>Photography studio</span>
          <p>
            {petal ? "Little beginnings," : "Fleeting moments,"}
            <br />
            <i>{petal ? "lasting memories." : "held forever."}</i>
          </p>
        </div>
      </div>
      <section>
        <Appearance />
        <div className="login-inner">
          <StudioName petal={petal} />
          <div className="eyebrow">Studio workspace</div>
          <h1>Welcome back</h1>
          <p>Sign in to manage {petal ? "Petal Stories" : "Roselanes by Jeev"}.</p>
          <LoginForm />
        </div>
        <nav aria-label="Choose studio">
          <a aria-current={!petal ? "page" : undefined} href="/login">
            Roselanes by Jeev
          </a>
          <a aria-current={petal ? "page" : undefined} href="/login?studio=petalstories">
            Petal Stories
          </a>
        </nav>
      </section>
    </main>
  );
}

export const PETAL_HOST = "petalstories.roselanesbyjeev.in";
export const ROSE_HOST = "roselanesbyjeev.in";

export function isPetalHost(host: string | null) {
  const name = host?.toLowerCase().split(":")[0];
  return name === PETAL_HOST || name === "petalstories.localhost";
}

export function studioOrigin(petal: boolean, host: string) {
  const [hostname, port] = host.split(":");
  if (["localhost", "127.0.0.1", "petalstories.localhost"].includes(hostname)) {
    return "http://" + (petal ? "petalstories.localhost" : "localhost") + (port ? ":" + port : "");
  }
  return "https://" + (petal ? PETAL_HOST : ROSE_HOST);
}

export const familyServices = ["Maternity portraits", "Newborn portraits", "Family portraits", "Milestone portraits", "Short film"];

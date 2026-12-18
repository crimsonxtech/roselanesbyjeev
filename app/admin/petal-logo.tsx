import Image from "next/image";

export function PetalLogo() {
  return (
    <Image className="quote-logo" src="/petalstories/logo.svg" alt="Petal Stories" width={150} height={48} unoptimized />
  );
}

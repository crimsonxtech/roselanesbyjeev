import { notFound } from "next/navigation";
import { galleryAdminStatus } from "@/lib/require-session";
import { StudioProvider } from "@/components/studio-context";
import GalleryProvider from "@/components/pixora/GalleryProvider";
import PixoraRoot from "@/components/pixora/PixoraRoot";
import GalleryHome from "@/components/pixora/GalleryHome";
import AlbumView from "@/components/pixora/AlbumView";
export default async function Preview({
  searchParams,
}: {
  searchParams: Promise<{ project?: string; studio?: string; album?: string; role?: string; draft?: string; design?:string }>;
}) {
  const { project, studio, album, role, draft, design } = await searchParams;
  if (!project || (await galleryAdminStatus())) notFound();
  const petal = studio === "petalstories";
  return (
    <StudioProvider value={petal}>
      <PixoraRoot>
        <GalleryProvider
          key={[project, studio, role, draft].join(":")}
          designPreview={design}
          draft={draft === "1"}
          client={project}
          preview={role === "client" ? "client" : "guest"}
        >
          {album ? <AlbumView key={album} albumId={album} /> : <GalleryHome />}
        </GalleryProvider>
      </PixoraRoot>
    </StudioProvider>
  );
}

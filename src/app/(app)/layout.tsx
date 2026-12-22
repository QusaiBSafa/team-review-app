import { Nav } from "@/components/nav";
import { WorkspaceProvider } from "@/components/workspace";
import { getMembers } from "@/lib/queries";
import { requireUser } from "@/lib/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const members = (await getMembers()).filter((m) => !m.archived);
  return (
    <WorkspaceProvider members={members}>
      <div className="min-h-dvh lg:flex">
        <Nav name={user.name} email={user.email} hasTeam={members.length > 0} />
        <main className="mx-auto w-full max-w-6xl min-w-0 px-4 pt-6 pb-40 sm:px-6 lg:px-10 lg:py-10">
          {children}
        </main>
      </div>
    </WorkspaceProvider>
  );
}

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { useIsMobile } from "@/hooks/useMobile";
import {
  BarChart3,
  Boxes,
  ChevronDown,
  FileBarChart,
  LayoutDashboard,
  LogOut,
  PanelLeft,
  Receipt,
  ShoppingCart,
  Users,
  WalletCards,
} from "lucide-react";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { DashboardLayoutSkeleton } from "./DashboardLayoutSkeleton";
import { Button } from "./ui/button";

const menuItems = [
  { icon: LayoutDashboard, label: "Visão geral", path: "/" },
  { icon: ShoppingCart, label: "Vendas", path: "/vendas" },
  { icon: Boxes, label: "Estoque", path: "/estoque" },
  { icon: Receipt, label: "Compras", path: "/compras" },
  { icon: Users, label: "Clientes", path: "/clientes" },
  { icon: BarChart3, label: "Equipe", path: "/equipe" },
  { icon: WalletCards, label: "Financeiro", path: "/financeiro" },
  { icon: FileBarChart, label: "Relatórios", path: "/relatorios" },
];

const SIDEBAR_WIDTH_KEY = "sidebar-width";
const DEFAULT_WIDTH = 272;
const MIN_WIDTH = 220;
const MAX_WIDTH = 380;

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH;
  });
  const { loading, user } = useAuth();

  useEffect(() => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, sidebarWidth.toString());
  }, [sidebarWidth]);

  if (loading) return <DashboardLayoutSkeleton />;

  if (!user) {
    return (
      <div className="min-h-screen grid place-items-center bg-[#f7f8f4] px-6">
        <div className="w-full max-w-md rounded-3xl border border-[#dfe5d7] bg-white p-10 text-center shadow-[0_24px_80px_-35px_rgba(34,57,34,.25)]">
          <div className="mx-auto mb-6 grid h-14 w-14 place-items-center rounded-2xl bg-[#e9f1dc] text-[#59753c]">
            <Boxes className="h-7 w-7" />
          </div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.24em] text-[#78965a]">EVS OS</p>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1f2b21]">Seu EVS, com clareza.</h1>
          <p className="mt-3 text-sm leading-6 text-[#718071]">Acesse a operação para acompanhar vendas, estoque, clientes e equipe em um só lugar.</p>
          <Button onClick={() => startLogin()} className="mt-8 h-12 w-full rounded-xl bg-[#2f5133] text-white hover:bg-[#234027]">Entrar no painel</Button>
        </div>
      </div>
    );
  }

  return (
    <SidebarProvider style={{ "--sidebar-width": `${sidebarWidth}px` } as CSSProperties}>
      <DashboardLayoutContent setSidebarWidth={setSidebarWidth}>{children}</DashboardLayoutContent>
    </SidebarProvider>
  );
}

type DashboardLayoutContentProps = { children: React.ReactNode; setSidebarWidth: (width: number) => void };

function DashboardLayoutContent({ children, setSidebarWidth }: DashboardLayoutContentProps) {
  const { user, logout } = useAuth();
  const accessQuery = trpc.workspace.access.useQuery({ organizationId: 1, unitId: 1 }, { retry: false });
  const roleLabel = accessQuery.data?.role ? accessQuery.data.role.charAt(0).toUpperCase() + accessQuery.data.role.slice(1) : "Gestor";
  const [location, setLocation] = useLocation();
  const { state, toggleSidebar } = useSidebar();
  const isCollapsed = state === "collapsed";
  const [isResizing, setIsResizing] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const activeMenuItem = menuItems.find(item => item.path === location) ?? menuItems[0];

  useEffect(() => {
    const move = (event: MouseEvent) => {
      if (!isResizing) return;
      const left = sidebarRef.current?.getBoundingClientRect().left ?? 0;
      const next = event.clientX - left;
      if (next >= MIN_WIDTH && next <= MAX_WIDTH) setSidebarWidth(next);
    };
    const up = () => setIsResizing(false);
    if (isResizing) {
      document.addEventListener("mousemove", move);
      document.addEventListener("mouseup", up);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    }
    return () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing, setSidebarWidth]);

  return (
    <>
      <div ref={sidebarRef} className="relative">
        <Sidebar collapsible="icon" className="border-r border-[#e2e8dc] bg-[#fbfcf9]" disableTransition={isResizing}>
          <SidebarHeader className="h-[88px] justify-center border-b border-[#e8eee2] px-4">
            <div className="flex items-center gap-3">
              <button onClick={toggleSidebar} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#e8f0de] text-[#55763b] transition hover:bg-[#dce9cd]" aria-label="Alternar menu">
                <PanelLeft className="h-4 w-4" />
              </button>
              {!isCollapsed && <div className="min-w-0"><p className="font-display text-lg font-semibold tracking-tight text-[#253427]">EVS OS</p><p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8a9b86]">Gestão operacional</p></div>}
            </div>
          </SidebarHeader>
          <SidebarContent className="px-3 py-5">
            {!isCollapsed && <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#9aa898]">Workspace</p>}
            <SidebarMenu className="gap-1">
              {menuItems.map(item => {
                const active = location === item.path;
                return <SidebarMenuItem key={item.path}><SidebarMenuButton isActive={active} onClick={() => setLocation(item.path)} tooltip={item.label} className={`h-11 rounded-xl px-3 text-sm transition ${active ? "bg-[#e8f0de] font-semibold text-[#355634] shadow-sm hover:bg-[#e8f0de]" : "text-[#6f7f6e] hover:bg-[#f0f4ec] hover:text-[#355634]"}`}><item.icon className="h-[18px] w-[18px]" /><span>{item.label}</span></SidebarMenuButton></SidebarMenuItem>;
              })}
            </SidebarMenu>
          </SidebarContent>
          <SidebarFooter className="border-t border-[#e8eee2] p-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><button className="flex w-full items-center gap-3 rounded-xl p-2 text-left transition hover:bg-[#f0f4ec] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9ab780]"><Avatar className="h-9 w-9 border border-[#d9e6cf]"><AvatarFallback className="bg-[#e8f0de] text-xs font-semibold text-[#55763b]">{user?.name?.charAt(0).toUpperCase() ?? "G"}</AvatarFallback></Avatar><div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden"><p className="truncate text-sm font-semibold text-[#354338]">{user?.name || "Gestor"}</p><p className="truncate text-xs text-[#8a9988]">{roleLabel} • EVS Centro</p></div><ChevronDown className="h-4 w-4 text-[#9aa898] group-data-[collapsible=icon]:hidden" /></button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52 rounded-xl border-[#e2e8dc]"><DropdownMenuItem onClick={logout} className="cursor-pointer text-[#a34e4e] focus:text-[#a34e4e]"><LogOut className="mr-2 h-4 w-4" />Sair do painel</DropdownMenuItem></DropdownMenuContent>
            </DropdownMenu>
          </SidebarFooter>
        </Sidebar>
        <div className={`absolute right-0 top-0 z-50 h-full w-1 cursor-col-resize hover:bg-[#9ab780]/40 ${isCollapsed ? "hidden" : ""}`} onMouseDown={() => setIsResizing(true)} />
      </div>
      <SidebarInset className="bg-[#f7f8f4]">
        <header className="sticky top-0 z-40 flex h-[88px] items-center justify-between border-b border-[#e4e9df] bg-[#f7f8f4]/95 px-5 backdrop-blur md:px-9">
          <div className="flex items-center gap-3"><SidebarTrigger className="h-9 w-9 rounded-lg md:hidden" /><div><p className="text-xs font-medium text-[#91a08e]">Workspace / {activeMenuItem.label}</p><h1 className="font-display text-xl font-semibold tracking-tight text-[#253427] md:text-2xl">{activeMenuItem.label}</h1></div></div>
          <div className="flex items-center gap-2"><div className="hidden items-center gap-2 rounded-xl border border-[#e0e7dc] bg-white px-3 py-2 text-xs text-[#607060] sm:flex"><span className="h-2 w-2 rounded-full bg-[#7ba35b]" />EVS Centro <ChevronDown className="h-3.5 w-3.5" /></div><Button variant="outline" size="icon" className="rounded-xl border-[#e0e7dc] bg-white text-[#657563]" aria-label="Notificações"><span className="relative"><span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#c77f58]" /><span className="block h-4 w-4 rounded-full border-2 border-current" /></span></Button></div>
        </header>
        <main className="min-h-[calc(100vh-88px)] p-4 md:p-8">{children}</main>
      </SidebarInset>
    </>
  );
}

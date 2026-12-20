import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  BookOpen,
  History,
  Home,
  Info,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Swords,
  X,
} from 'lucide-react';
import { FlintLogoMark } from './FlintLogoMark';
import { ControlTip } from './ControlTip';

export type AppPage = 'home' | 'play' | 'review' | 'learn' | 'about';

interface SidebarNavProps {
  activePage: AppPage;
  collapsed: boolean;
  mobileOpen: boolean;
  onSelectPage: (page: AppPage) => void;
  onToggleCollapse: () => void;
  onOpenSettings: () => void;
  onOpenMobile: () => void;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: AppPage;
  label: string;
  icon: React.FC<{ className?: string; 'aria-hidden'?: boolean }>;
}> = [
  { id: 'home', label: '主页', icon: Home },
  { id: 'play', label: '下棋', icon: Swords },
  { id: 'review', label: '复盘', icon: History },
  { id: 'learn', label: '学习', icon: BookOpen },
  { id: 'about', label: '关于', icon: Info },
];

const INDICATOR_HEIGHT = 20;

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activePage,
  collapsed,
  mobileOpen,
  onSelectPage,
  onToggleCollapse,
  onOpenSettings,
  onOpenMobile,
  onCloseMobile,
}) => {
  const navRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<Partial<Record<AppPage, HTMLButtonElement | null>>>({});
  const [indicator, setIndicator] = useState<{ y: number; visible: boolean }>({
    y: 0,
    visible: false,
  });

  // Measure strictly relative to the shared <nav> container so ControlTip's position:relative never skews offsetTop
  const syncIndicator = useCallback(() => {
    const navEl = navRef.current;
    const activeEl = itemRefs.current[activePage];
    if (!navEl || !activeEl) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const navRect = navEl.getBoundingClientRect();
    const btnRect = activeEl.getBoundingClientRect();
    const y = Math.round(
      btnRect.top - navRect.top + navEl.scrollTop + (btnRect.height - INDICATOR_HEIGHT) / 2
    );
    setIndicator((prev) => (prev.y === y && prev.visible ? prev : { y, visible: true }));
  }, [activePage]);

  useLayoutEffect(() => {
    syncIndicator();

    const rafId = window.requestAnimationFrame(syncIndicator);
    let fontsCancelled = false;
    if (document.fonts && typeof document.fonts.ready?.then === 'function') {
      document.fonts.ready
        .then(() => {
          if (!fontsCancelled) syncIndicator();
        })
        .catch(() => {});
    }

    const navEl = navRef.current;
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && navEl) {
      observer = new ResizeObserver(syncIndicator);
      observer.observe(navEl);
      const activeEl = itemRefs.current[activePage];
      if (activeEl) observer.observe(activeEl);
    }

    window.addEventListener('resize', syncIndicator);
    return () => {
      fontsCancelled = true;
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', syncIndicator);
    };
  }, [syncIndicator, activePage, collapsed, mobileOpen]);

  const handleNavClick = (page: AppPage) => {
    onSelectPage(page);
    onCloseMobile();
  };

  const collapseLabel = collapsed ? '展开侧边栏' : '收起侧边栏';

  return (
    <>
      {/* Mobile / Narrow Screen Top Bar */}
      <div className="app-mobile-bar" data-testid="mobile-top-bar">
        <div className="app-mobile-left">
          <button
            type="button"
            className="app-icon-btn"
            aria-label="打开导航菜单"
            data-testid="mobile-menu-btn"
            onClick={onOpenMobile}
          >
            <Menu size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="app-brand-link"
            onClick={() => handleNavClick('home')}
          >
            <FlintLogoMark size={26} />
            <span className="app-brand-text">Flint Chess</span>
          </button>
        </div>

        <div className="app-mobile-actions">
          <button
            type="button"
            className="app-icon-btn"
            aria-label="打开设置"
            data-testid="mobile-open-settings-btn"
            onClick={onOpenSettings}
          >
            <Settings size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Mobile Drawer Backdrop */}
      <div
        className={`app-sidebar-backdrop ${mobileOpen ? 'is-open' : ''}`}
        aria-hidden="true"
        onClick={onCloseMobile}
      />

      {/* Left Fixed Sidebar (Desktop, collapsible) / Slide-over Drawer (Mobile) */}
      <aside
        className={`app-sidebar ${collapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'is-open' : ''}`}
        aria-label="主导航"
        data-testid="app-sidebar"
      >
        <div className="app-brand">
          <ControlTip label="Flint Chess" side="right" disabled={!collapsed}>
            <button
              type="button"
              className="app-brand-link"
              aria-label="Flint Chess 主页"
              onClick={() => handleNavClick('home')}
            >
              <FlintLogoMark size={28} />
              <span className="app-brand-text">Flint Chess</span>
            </button>
          </ControlTip>
          <button
            type="button"
            className="app-drawer-close"
            aria-label="关闭导航菜单"
            onClick={onCloseMobile}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <nav ref={navRef} className="app-nav">
          {/* Fluent Design independent sliding active indicator (same positioning parent as buttons) */}
          <span
            className="nav-indicator app-nav-indicator"
            data-testid="nav-sliding-indicator"
            aria-hidden="true"
            style={{
              height: `${INDICATOR_HEIGHT}px`,
              transform: `translateY(${indicator.y}px)`,
              opacity: indicator.visible ? 1 : 0,
            }}
          />

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <ControlTip
                key={item.id}
                label={item.label}
                side="right"
                disabled={!collapsed}
                className="app-tip-full"
              >
                <button
                  ref={(el) => {
                    itemRefs.current[item.id] = el;
                  }}
                  type="button"
                  data-testid={`nav-item-${item.id}`}
                  aria-current={active ? 'page' : undefined}
                  aria-label={item.label}
                  className={`app-nav-item ${active ? 'is-active' : ''}`}
                  onClick={() => handleNavClick(item.id)}
                >
                  <Icon className="app-nav-icon" aria-hidden={true} />
                  <span className="app-nav-label">{item.label}</span>
                </button>
              </ControlTip>
            );
          })}
        </nav>

        <div className="app-sidebar-footer">
          <ControlTip
            label={collapseLabel}
            side="right"
            disabled={!collapsed}
            className="app-tip-full app-tip-collapse"
          >
            <button
              type="button"
              data-testid="toggle-sidebar-collapse-btn"
              className="app-tool-btn app-tool-btn-collapse"
              aria-label={collapseLabel}
              aria-expanded={!collapsed}
              onClick={onToggleCollapse}
            >
              <span className="app-tool-btn-icon" aria-hidden="true">
                {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
              </span>
              <span className="app-tool-label">{collapseLabel}</span>
            </button>
          </ControlTip>

          <ControlTip
            label="设置"
            side="right"
            disabled={!collapsed}
            className="app-tip-full"
          >
            <button
              type="button"
              data-testid="open-settings-btn"
              className="app-tool-btn"
              aria-label="打开设置"
              onClick={() => {
                onCloseMobile();
                onOpenSettings();
              }}
            >
              <span className="app-tool-btn-icon" aria-hidden="true">
                <Settings size={17} />
              </span>
              <span className="app-tool-label">设置</span>
            </button>
          </ControlTip>
        </div>
      </aside>
    </>
  );
};

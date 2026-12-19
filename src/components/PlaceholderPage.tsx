import React from 'react';
import { ArrowRight, BookOpen, Cpu, History, Info, Swords, Users } from 'lucide-react';
import type { AppPage } from './SidebarNav';
import { FlintLogoMark } from './FlintLogoMark';

export type PlayMode = 'ai' | 'lan';

interface PlaceholderPageProps {
  page: Exclude<AppPage, 'review'>;
  playMode: PlayMode;
  onChangePlayMode: (mode: PlayMode) => void;
  onOpenPlayMode: (mode: PlayMode) => void;
  onGoToReview: () => void;
  onGoToLearn: () => void;
}

export const PlaceholderPage: React.FC<PlaceholderPageProps> = ({
  page,
  playMode,
  onChangePlayMode,
  onOpenPlayMode,
  onGoToReview,
  onGoToLearn,
}) => {
  if (page === 'home') {
    return (
      <section className="home-dashboard" aria-label="主页" data-testid="page-home">
        <div className="home-dashboard-inner">
          {/* Brand Hero */}
          <header className="home-hero">
            <FlintLogoMark size={44} />
            <div className="home-hero-text">
              <h1 className="home-hero-title">Flint Chess</h1>
              <p className="home-hero-subtitle">克制、专注的国际象棋对弈与复盘空间。</p>
            </div>
          </header>

          {/* Primary Play Grid (2 large side-by-side cards) */}
          <div className="home-section">
            <span className="home-section-label">开始对弈</span>
            <div className="home-grid-primary">
              <button
                type="button"
                className="home-card home-card-primary"
                data-testid="home-card-ai"
                onClick={() => onOpenPlayMode('ai')}
              >
                <div className="home-card-icon" aria-hidden="true">
                  <Cpu size={22} />
                </div>
                <div className="home-card-body">
                  <h2 className="home-card-title">人机对战</h2>
                  <p className="home-card-desc">与本地 Stockfish 引擎对弈，可调难度</p>
                </div>
                <ArrowRight size={17} className="home-card-arrow" aria-hidden="true" />
              </button>

              <button
                type="button"
                className="home-card home-card-primary"
                data-testid="home-card-lan"
                onClick={() => onOpenPlayMode('lan')}
              >
                <div className="home-card-icon" aria-hidden="true">
                  <Users size={22} />
                </div>
                <div className="home-card-body">
                  <h2 className="home-card-title">局域网 PK</h2>
                  <p className="home-card-desc">4 位房间号联机对弈，支持实时观战</p>
                </div>
                <ArrowRight size={17} className="home-card-arrow" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Secondary Utility Grid (2 cards) */}
          <div className="home-section">
            <span className="home-section-label">复盘与进阶</span>
            <div className="home-grid-secondary">
              <button
                type="button"
                className="home-card home-card-secondary"
                data-testid="home-card-review"
                onClick={onGoToReview}
              >
                <div className="home-card-icon" aria-hidden="true">
                  <History size={19} />
                </div>
                <div className="home-card-body">
                  <h2 className="home-card-title">复盘</h2>
                  <p className="home-card-desc">导入对局、逐着评分与引擎剖析</p>
                </div>
                <ArrowRight size={16} className="home-card-arrow" aria-hidden="true" />
              </button>

              <button
                type="button"
                className="home-card home-card-secondary"
                data-testid="home-card-learn"
                onClick={onGoToLearn}
              >
                <div className="home-card-icon" aria-hidden="true">
                  <BookOpen size={19} />
                </div>
                <div className="home-card-body">
                  <h2 className="home-card-title">学习</h2>
                  <p className="home-card-desc">开局谱、残局训练与战术题库</p>
                </div>
                <ArrowRight size={16} className="home-card-arrow" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (page === 'play') {
    const isAi = playMode === 'ai';
    return (
      <section className="app-page-center" aria-label="下棋" data-testid="page-play">
        <div className="app-placeholder-icon" aria-hidden="true">
          <Swords size={24} />
        </div>
        <h1 className="app-placeholder-title">{isAi ? '人机对战' : '局域网 PK'}</h1>
        <p className="app-page-subtitle">
          {isAi
            ? '与本地 Stockfish 引擎对弈，可调难度与执子颜色。功能即将上线。'
            : '通过 4 位房间号发起局域网联机对弈，并支持实时观战。功能即将上线。'}
        </p>

        <div className="play-mode-tabs" role="tablist" aria-label="对弈模式">
          <button
            type="button"
            role="tab"
            data-testid="play-tab-ai"
            aria-selected={isAi}
            className={`play-mode-tab ${isAi ? 'is-active' : ''}`}
            onClick={() => onChangePlayMode('ai')}
          >
            <Cpu size={14} aria-hidden="true" />
            <span>人机对战</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="play-tab-lan"
            aria-selected={!isAi}
            className={`play-mode-tab ${!isAi ? 'is-active' : ''}`}
            onClick={() => onChangePlayMode('lan')}
          >
            <Users size={14} aria-hidden="true" />
            <span>局域网 PK</span>
          </button>
        </div>
      </section>
    );
  }

  const meta: Record<
    'learn' | 'about',
    {
      title: string;
      subtitle: string;
      icon: React.FC<{ size?: number; 'aria-hidden'?: boolean }>;
    }
  > = {
    learn: {
      title: '学习',
      subtitle: '开局谱、残局训练与战术题库即将推出，敬请期待。',
      icon: BookOpen,
    },
    about: {
      title: '关于',
      subtitle: 'Flint Chess 致力于提供安静、精准的国际象棋工具体验。',
      icon: Info,
    },
  };

  const current = meta[page];
  const Icon = current.icon;

  return (
    <section
      className="app-page-center"
      aria-label={current.title}
      data-testid={`page-${page}`}
    >
      <div className="app-placeholder-icon" aria-hidden="true">
        <Icon size={24} />
      </div>
      <h1 className="app-placeholder-title">{current.title}</h1>
      <p className="app-page-subtitle">{current.subtitle}</p>
    </section>
  );
};

import { css } from "lit";

export const FILTER_MAINTENANCE_CARD_STYLES = css`
  .fm-title {
    margin: 0;
  }

  .fm-post-error {
    margin-bottom: 10px;
  }

  .fm-list {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: hidden;
  }

  .fm-filter-row {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 10px 12px;
    background: transparent;
    border-bottom: 1px solid var(--mv-divider);
  }

  .fm-filter-row:last-child {
    border-bottom: none;
  }

  .fm-filter-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .fm-filter-name-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 26px;
    padding: 3px 4px;
    margin-block: -3px;
    margin-inline-start: -4px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--primary-text-color);
    font: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    text-align: start;
    text-decoration: none;
    transition: color 120ms ease;
  }

  .fm-filter-name-text {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
  }

  .fm-filter-name-static {
    display: inline-flex;
    align-items: center;
    min-height: 26px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
  }

  .fm-filter-name-btn:hover {
    color: var(--mv-primary-ink);
  }

  .fm-filter-name-btn:hover .mv-drill-icon {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  .fm-profile-tag {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    color: var(--secondary-text-color);
  }

  @container (max-width: 390px) {
    .fm-profile-tag {
      display: none;
    }
  }

  .fm-bar-track {
    width: 100%;
    height: 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-subtle);
    overflow: hidden;
  }

  .fm-bar-fill {
    height: 100%;
    border-radius: var(--mv-radius-pill);
    transition: width 220ms ease;
  }

  .fm-bar-fill.ok {
    background: var(--mv-recovery-accent);
  }

  .fm-bar-fill.soon {
    background: var(--mv-warn-accent);
  }

  .fm-bar-fill.due {
    background: var(--error-color, #e53935);
  }

  .fm-filter-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-inline: -4px;
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .fm-filter-meta > span {
    padding-inline: 4px;
  }

  .fm-meta-link {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    padding: 2px 4px;
    margin-block: -2px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--secondary-text-color);
    font: inherit;
    font-size: var(--mv-font-xs);
    cursor: pointer;
    text-decoration: underline dotted;
    text-underline-offset: 2px;
    transition: color 120ms ease;
  }

  .fm-meta-link:hover {
    color: var(--mv-primary-ink);
  }

  @media (prefers-reduced-motion: reduce) {
    .fm-bar-fill,
    .fm-filter-name-btn,
    .fm-meta-link {
      transition: none;
    }
  }
`;

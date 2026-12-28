import React, { useMemo, useState } from 'react';
import { ChartColumn, Lightbulb, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import type {
  CategorySpendItem,
  MonthlyCashflowPoint,
  SpendingInsight,
} from '@/core/models';
import {
  formatCompactRupiah,
  formatCompactRupiahDisplay,
  formatRupiahDisplay,
  getMonthKey,
  getMonthLabel,
  maskRupiahText,
} from '@/core/utils/format';
import { DynamicIcon } from '@/ui/Icon';
import {
  Card,
  EmptyState,
  FadeIn,
  IconButton,
  ProgressBar,
  RollingCurrency,
  ScreenHeader,
  Segmented,
} from '@/ui/components';
import { useTheme } from '@/ui/theme';

interface ReportsScreenProps {
  monthlySeries: MonthlyCashflowPoint[];
  topCategories: CategorySpendItem[];
  insights: SpendingInsight[];
  monthlyIncome: number;
  monthlyExpense: number;
  refreshing: boolean;
  onRefresh: () => void;
}

type ChartPeriod = '1' | '3' | '6';

const PERIOD_OPTIONS: Array<{ value: ChartPeriod; label: string }> = [
  { value: '1', label: '1B' },
  { value: '3', label: '3B' },
  { value: '6', label: '6B' },
];

const GRID_STEPS = [1, 0.75, 0.5, 0.25, 0];
const DONUT_RADIUS = 36;
const DONUT_STROKE = 12;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

export const ReportsScreen = React.memo(function ReportsScreen({
  monthlySeries,
  topCategories,
  insights,
  monthlyIncome,
  monthlyExpense,
  refreshing,
  onRefresh,
}: ReportsScreenProps) {
  const { theme, hideAmounts } = useTheme();
  const [period, setPeriod] = useState<ChartPeriod>('6');
  const surplus = monthlyIncome - monthlyExpense;
  const savingsRatio =
    monthlyIncome > 0 ? Math.round(((monthlyIncome - monthlyExpense) / monthlyIncome) * 100) : 0;

  const periodMonths = Number.parseInt(period, 10);
  const visibleSeries = useMemo(
    () => monthlySeries.slice(-periodMonths),
    [monthlySeries, periodMonths]
  );

  const chart = useMemo(() => {
    const peak = visibleSeries.reduce(
      (max, pt) => Math.max(max, pt.income, pt.expense),
      0
    );
    const scaleMax = Math.max(100_000, Math.ceil((peak * 1.15) / 100_000) * 100_000);
    return {
      scaleMax,
      ticks: GRID_STEPS.map((step) => ({
        step,
        value: Math.round(scaleMax * step),
      })),
      months: visibleSeries.map((pt) => ({
        ...pt,
        incomePct: pt.income > 0 ? Math.max(2, (pt.income / scaleMax) * 100) : 0,
        expensePct: pt.expense > 0 ? Math.max(2, (pt.expense / scaleMax) * 100) : 0,
      })),
    };
  }, [visibleSeries]);

  const hasChartData = visibleSeries.some((p) => p.income > 0 || p.expense > 0);

  const donut = useMemo(() => {
    const total = topCategories.reduce((sum, cat) => sum + cat.amount, 0);
    let cumulative = 0;
    const segments = topCategories.map((cat) => {
      const ratio = total > 0 ? cat.amount / total : 0;
      const dash = ratio * DONUT_CIRCUMFERENCE;
      const offset = -cumulative * DONUT_CIRCUMFERENCE;
      cumulative += ratio;
      return { cat, dash, offset };
    });
    return { total, segments };
  }, [topCategories]);

  const totalLabel = hideAmounts
    ? formatCompactRupiahDisplay(donut.total, true)
    : `Rp${formatCompactRupiah(donut.total)}`;

  const chartAriaLabel = `Grafik batang pemasukan dan pengeluaran ${periodMonths} bulan terakhir`;

  return (
    <div className="screen screen-reports">
      <ScreenHeader
        title="Laporan"
        subtitle={`Analisis ${getMonthLabel(getMonthKey())}`}
        actions={
          <IconButton
            label="Muat ulang laporan"
            bordered
            disabled={refreshing}
            onClick={onRefresh}
          >
            <RefreshCw size={17} className={refreshing ? 'spin' : undefined} aria-hidden="true" />
          </IconButton>
        }
      />

      <div className="reports-stack">
        <FadeIn delay={0}>
          <Card className="report-card">
            <h2 className="report-title">Rasio Tabungan Bulan Ini</h2>
            <div className="ratio-row">
              <div className="ratio-main">
                <RollingCurrency
                  value={savingsRatio}
                  formatter={(n) => `${n}`}
                  suffix="%"
                  className="ratio-big"
                />
                <p
                  className="ratio-sub"
                  style={{ color: surplus >= 0 ? theme.textSecondary : theme.expense }}
                >
                  {surplus >= 0
                    ? `Surplus ${formatRupiahDisplay(surplus, hideAmounts)}`
                    : `Defisit ${formatRupiahDisplay(Math.abs(surplus), hideAmounts)}`}
                </p>
              </div>
              <div className="ratio-stats">
                <span className="ratio-stat-line" style={{ color: theme.income }}>
                  Masuk: {formatCompactRupiahDisplay(monthlyIncome, hideAmounts)}
                </span>
                <span className="ratio-stat-line" style={{ color: theme.expense }}>
                  Keluar: {formatCompactRupiahDisplay(monthlyExpense, hideAmounts)}
                </span>
              </div>
            </div>
            <div className="ratio-accent" style={{ color: surplus >= 0 ? theme.income : theme.expense }}>
              <ProgressBar
                key={`ratio-${period}`}
                animated
                ratio={Math.max(0, Math.min(1, savingsRatio / 100))}
                color={surplus >= 0 ? theme.income : theme.expense}
                height={10}
                label={`Rasio tabungan ${savingsRatio}%`}
              />
            </div>
            <p className="footnote">
              Nominal transfer dikecualikan. Biaya admin masuk ke kategori Biaya Admin.
            </p>
          </Card>
        </FadeIn>

        {insights.length > 0 ? (
          <FadeIn delay={40}>
            <section className="insights-wrap" aria-label="Insight mingguan">
              <h2 className="section-label">Insight Mingguan (maks. 2)</h2>
              <div className="insights-grid">
                {insights.slice(0, 2).map((ins) => {
                  const severityClass =
                    ins.severity === 'warning'
                      ? 'is-warning'
                      : ins.severity === 'positive'
                        ? 'is-positive'
                        : 'is-info';
                  const InsightIcon =
                    ins.severity === 'warning'
                      ? TrendingUp
                      : ins.severity === 'positive'
                        ? TrendingDown
                        : Lightbulb;
                  return (
                    <div key={ins.id} className={`insight-card ${severityClass}`}>
                      <span className="insight-icon" aria-hidden="true">
                        <InsightIcon size={20} />
                      </span>
                      <div className="insight-body">
                        <h3 className="insight-title">
                          {hideAmounts ? maskRupiahText(ins.title) : ins.title}
                        </h3>
                        <p className="insight-detail">
                          {hideAmounts ? maskRupiahText(ins.detail) : ins.detail}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </FadeIn>
        ) : null}

        <FadeIn delay={80}>
          <Card className="report-card">
            <div className="chart-header">
              <h2 className="report-title">Arus Kas {periodMonths} Bulan (rb)</h2>
              <div className="chart-controls">
                <Segmented
                  options={PERIOD_OPTIONS}
                  value={period}
                  onChange={setPeriod}
                  ariaLabel="Periode grafik arus kas"
                />
                <div className="legend-row" aria-label="Legenda grafik">
                  <span className="legend-item">
                    <span className="legend-dot" style={{ backgroundColor: theme.income }} />
                    Masuk
                  </span>
                  <span className="legend-item">
                    <span className="legend-dot" style={{ backgroundColor: theme.expense }} />
                    Keluar
                  </span>
                </div>
              </div>
            </div>

            {hasChartData ? (
              <div className="chart" role="img" aria-label={chartAriaLabel}>
                <div className="chart-y-axis" aria-hidden="true">
                  {chart.ticks.map((tick) => (
                    <span key={tick.step} className="chart-tick">
                      {tick.value === 0 ? '0' : formatCompactRupiahDisplay(tick.value, hideAmounts)}
                    </span>
                  ))}
                </div>
                <div className="chart-plot">
                  <div className="chart-grid" aria-hidden="true">
                    {chart.ticks.map((tick) => (
                      <span key={tick.step} className="chart-grid-line" />
                    ))}
                  </div>
                  <div
                    key={`bars-${period}`}
                    className="chart-months"
                    style={{ gridTemplateColumns: `repeat(${periodMonths}, minmax(0, 1fr))` }}
                  >
                    {chart.months.map((pt, index) => (
                      <div
                        key={pt.monthKey}
                        className="chart-month"
                        style={{ '--bar-delay': `${index * 40}ms` } as React.CSSProperties}
                        aria-label={`${pt.label}: masuk ${formatRupiahDisplay(
                          pt.income,
                          hideAmounts
                        )}, keluar ${formatRupiahDisplay(pt.expense, hideAmounts)}`}
                      >
                        <div className="chart-pair" aria-hidden="true">
                          <div className="chart-bar-slot">
                            <span
                              className="chart-bar is-income"
                              style={{
                                height: `${pt.incomePct}%`,
                                backgroundColor: theme.income,
                              }}
                              title={`Masuk ${formatRupiahDisplay(pt.income, hideAmounts)}`}
                            />
                          </div>
                          <div className="chart-bar-slot">
                            <span
                              className="chart-bar is-expense"
                              style={{
                                height: `${pt.expensePct}%`,
                                backgroundColor: theme.expense,
                              }}
                              title={`Keluar ${formatRupiahDisplay(pt.expense, hideAmounts)}`}
                            />
                          </div>
                        </div>
                        <span className="chart-month-label" aria-hidden="true">
                          {pt.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<ChartColumn size={26} />}
                title="Belum ada data grafik"
                message={`Belum ada pemasukan atau pengeluaran dalam ${periodMonths} bulan terakhir.`}
              />
            )}
          </Card>
        </FadeIn>

        <FadeIn delay={120}>
          <Card className="report-card">
            <div className="donut-header">
              <h2 className="report-title">Kategori Pengeluaran Terbesar</h2>
              {topCategories.length > 0 ? (
                <span className="donut-total-inline num">
                  Total {formatRupiahDisplay(donut.total, hideAmounts)}
                </span>
              ) : null}
            </div>
            {topCategories.length === 0 ? (
              <EmptyState
                icon={<ChartColumn size={26} />}
                title="Belum ada pengeluaran"
                message="Catat pengeluaran bulan ini untuk melihat kategori pengeluaran terbesar."
              />
            ) : (
              <div className="donut-layout">
                <div className="donut-chart-wrap">
                  <svg
                    key={`donut-${period}`}
                    className="donut-chart"
                    viewBox="0 0 100 100"
                    role="img"
                    aria-label={`Donut chart kategori pengeluaran terbesar, total ${formatRupiahDisplay(
                      donut.total,
                      hideAmounts
                    )}`}
                  >
                    <circle
                      className="donut-track"
                      cx="50"
                      cy="50"
                      r={DONUT_RADIUS}
                      fill="none"
                      strokeWidth={DONUT_STROKE}
                    />
                    {donut.segments.map(({ cat, dash, offset }) => (
                      <circle
                        key={cat.categoryId}
                        className="donut-segment"
                        cx="50"
                        cy="50"
                        r={DONUT_RADIUS}
                        fill="none"
                        stroke={cat.color}
                        strokeWidth={DONUT_STROKE}
                        strokeDasharray={`${dash} ${DONUT_CIRCUMFERENCE - dash}`}
                        strokeDashoffset={offset}
                        transform="rotate(-90 50 50)"
                      >
                        <title>
                          {cat.categoryName}: {formatRupiahDisplay(cat.amount, hideAmounts)} (
                          {cat.percentage}%)
                        </title>
                      </circle>
                    ))}
                    <text
                      className="donut-center-total num"
                      x="50"
                      y="47"
                      textAnchor="middle"
                      dominantBaseline="central"
                    >
                      {totalLabel}
                    </text>
                    <text
                      className="donut-center-label"
                      x="50"
                      y="58"
                      textAnchor="middle"
                      dominantBaseline="central"
                    >
                      Total
                    </text>
                  </svg>
                </div>
                <ul className="donut-legend">
                  {topCategories.map((cat) => (
                    <li key={cat.categoryId} className="donut-legend-item">
                      <span
                        className="donut-legend-swatch"
                        style={{ backgroundColor: cat.color }}
                        aria-hidden="true"
                      />
                      <span className="donut-legend-icon" aria-hidden="true">
                        <DynamicIcon name={cat.icon} size={16} color={cat.color} />
                      </span>
                      <span className="donut-legend-name">{cat.categoryName}</span>
                      <span className="donut-legend-value num">
                        {formatRupiahDisplay(cat.amount, hideAmounts)}
                      </span>
                      <span className="donut-legend-pct num">{cat.percentage}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        </FadeIn>
      </div>
    </div>
  );
});

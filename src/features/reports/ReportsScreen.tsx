import React, { useMemo } from 'react';
import { ChartColumn, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import type {
  CategorySpendItem,
  MonthlyCashflowPoint,
  SpendingInsight,
} from '@/core/models';
import {
  formatCompactRupiah,
  formatRupiah,
  getMonthKey,
  getMonthLabel,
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

const GRID_STEPS = [1, 0.75, 0.5, 0.25, 0];

export const ReportsScreen = React.memo(function ReportsScreen({
  monthlySeries,
  topCategories,
  insights,
  monthlyIncome,
  monthlyExpense,
  refreshing,
  onRefresh,
}: ReportsScreenProps) {
  const { theme } = useTheme();
  const surplus = monthlyIncome - monthlyExpense;
  const savingsRatio =
    monthlyIncome > 0 ? Math.round(((monthlyIncome - monthlyExpense) / monthlyIncome) * 100) : 0;

  const chart = useMemo(() => {
    const peak = monthlySeries.reduce(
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
      months: monthlySeries.map((pt) => ({
        ...pt,
        incomePct: pt.income > 0 ? Math.max(2, (pt.income / scaleMax) * 100) : 0,
        expensePct: pt.expense > 0 ? Math.max(2, (pt.expense / scaleMax) * 100) : 0,
      })),
    };
  }, [monthlySeries]);

  const hasChartData = monthlySeries.some((p) => p.income > 0 || p.expense > 0);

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
                    ? `Surplus ${formatRupiah(surplus)}`
                    : `Defisit ${formatRupiah(Math.abs(surplus))}`}
                </p>
              </div>
              <div className="ratio-stats">
                <span className="ratio-stat-line" style={{ color: theme.income }}>
                  Masuk: {formatCompactRupiah(monthlyIncome)}
                </span>
                <span className="ratio-stat-line" style={{ color: theme.expense }}>
                  Keluar: {formatCompactRupiah(monthlyExpense)}
                </span>
              </div>
            </div>
            <div className="ratio-accent" style={{ color: surplus >= 0 ? theme.income : theme.expense }}>
              <ProgressBar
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
              <h2 className="section-label">Insight Mingguan (vs rata-rata 4 minggu)</h2>
              <div className="insights-grid">
                {insights.map((ins) => {
                  const isWarn = ins.severity === 'warning';
                  return (
                    <div
                      key={ins.id}
                      className={`insight-card ${isWarn ? 'is-warning' : 'is-positive'}`}
                    >
                      <span className="insight-icon" aria-hidden="true">
                        {isWarn ? <TrendingUp size={20} /> : <TrendingDown size={20} />}
                      </span>
                      <div className="insight-body">
                        <h3 className="insight-title">{ins.title}</h3>
                        <p className="insight-detail">{ins.detail}</p>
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
              <h2 className="report-title">Arus Kas 6 Bulan (rb)</h2>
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

            {hasChartData ? (
              <div
                className="chart"
                role="img"
                aria-label="Grafik batang pemasukan dan pengeluaran enam bulan terakhir"
              >
                <div className="chart-y-axis" aria-hidden="true">
                  {chart.ticks.map((tick) => (
                    <span key={tick.step} className="chart-tick">
                      {tick.value === 0 ? '0' : formatCompactRupiah(tick.value)}
                    </span>
                  ))}
                </div>
                <div className="chart-plot">
                  <div className="chart-grid" aria-hidden="true">
                    {chart.ticks.map((tick) => (
                      <span key={tick.step} className="chart-grid-line" />
                    ))}
                  </div>
                  <div className="chart-months">
                    {chart.months.map((pt) => (
                      <div
                        key={pt.monthKey}
                        className="chart-month"
                        aria-label={`${pt.label}: masuk ${formatRupiah(pt.income)}, keluar ${formatRupiah(pt.expense)}`}
                      >
                        <div className="chart-pair" aria-hidden="true">
                          <div className="chart-bar-slot">
                            <span
                              className="chart-bar is-income"
                              style={{
                                height: `${pt.incomePct}%`,
                                backgroundColor: theme.income,
                              }}
                              title={`Masuk ${formatRupiah(pt.income)}`}
                            />
                          </div>
                          <div className="chart-bar-slot">
                            <span
                              className="chart-bar is-expense"
                              style={{
                                height: `${pt.expensePct}%`,
                                backgroundColor: theme.expense,
                              }}
                              title={`Keluar ${formatRupiah(pt.expense)}`}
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
                message="Catat pemasukan dan pengeluaran untuk melihat tren arus kas bulanan."
              />
            )}
          </Card>
        </FadeIn>

        <FadeIn delay={120}>
          <Card className="report-card">
            <h2 className="report-title">Kategori Pengeluaran Terbesar</h2>
            {topCategories.length === 0 ? (
              <p className="empty-line">Belum ada pengeluaran pada bulan ini.</p>
            ) : (
              <div className="category-list">
                {topCategories.map((cat) => (
                  <div key={cat.categoryId} className="cat-item">
                    <div className="cat-top">
                      <span className="cat-name-row">
                        <DynamicIcon name={cat.icon} size={16} color={cat.color} />
                        <span className="cat-name">{cat.categoryName}</span>
                      </span>
                      <span className="cat-val num">
                        {formatRupiah(cat.amount)} ({cat.percentage}%)
                      </span>
                    </div>
                    <ProgressBar
                      ratio={cat.percentage / 100}
                      color={cat.color}
                      height={7}
                      label={`Porsi ${cat.categoryName} ${cat.percentage}%`}
                    />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </FadeIn>
      </div>
    </div>
  );
});

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  model,
  output,
  viewChild, signal,
} from '@angular/core';
import { forkJoin } from 'rxjs';
import * as echarts from 'echarts';
import { DATE_RANGE_DATE_PROVIDERS } from '../date-range-date-adapter';
import { MATERIAL_MODULES } from '@app/shared/material.imports';
import { DashboardService } from '../../services/dashboard.service';
import { SnackbarService } from '@app/shared/components/snackbar/snackbar.service';
import { getErrorMessage } from '@app/shared/utils/error-message.util';

@Component({
  selector: 'app-financial-chart',
  standalone: true,
  imports: [MATERIAL_MODULES],
  providers: DATE_RANGE_DATE_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './financial-chart.component.html',
  styleUrl: './financial-chart.component.scss',
})
export class FinancialChartComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly chartContainer = viewChild<ElementRef<HTMLDivElement>>('chartContainer');
  private readonly dashboardService = inject(DashboardService);
  private readonly snackbarService = inject(SnackbarService);

  private chartInstance: echarts.ECharts | null = null;
  private themeObserver: MutationObserver | null = null;
  private chartData: {
    income: Array<{ month: string; total: string }>;
    unpaid: Array<{ month: string; total: string }>;
    overdue: Array<{ month: string; total: string }>;
  } | null = null;

  readonly dateRangeStart = model.required<Date | null>();
  readonly dateRangeEnd = model.required<Date | null>();
  readonly maxDate = input<Date>(new Date());
  readonly dateRangeChange = output<{ start: Date | null; end: Date | null }>();
  readonly showCollected = signal(true);
  readonly showUnpaid = signal(true);
  readonly showOverdue = signal(true);
  readonly isLoading = signal(false);

  constructor() {
    afterNextRender(() => {
      this.initChart();
      this.fetchChartData();
    });

    this.destroyRef.onDestroy(() => {
      if (this.chartInstance) {
        try {
          this.chartInstance.dispose();
        } catch {
          // Ignore cleanup errors in headless test environments
        }
        this.chartInstance = null;
      }
      this.themeObserver?.disconnect();
      this.themeObserver = null;
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', this.onResize);
      }
    });
  }

  private onResize = (): void => {
    if (this.chartInstance) {
      try {
        this.chartInstance.resize();
      } catch {
        // Ignore resize errors in test environments
      }
    }
  };

  private initChart(): void {
    const element = this.chartContainer()?.nativeElement;
    if (!element) {
      return;
    }

    if (typeof document !== 'undefined') {
      try {
        const canvas = document.createElement('canvas');
        if (!canvas.getContext || !canvas.getContext('2d')) {
          return;
        }
      } catch {
        return;
      }
    }

    try {
      this.chartInstance = echarts.init(element);

      const option: echarts.EChartsOption = {};

      this.chartInstance.setOption(option);
      if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
        this.themeObserver = new MutationObserver(() => {
          if (this.chartData) {
            this.updateChart(
              this.chartData.income,
              this.chartData.unpaid,
              this.chartData.overdue,
            );
          }
        });
        this.themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['class'],
        });
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('resize', this.onResize);
      }
    } catch {
      // In environments where canvas rendering fails, handle gracefully
    }
  }

  toggleCollected(): void {
    const nextValue = !this.showCollected();
    this.showCollected.set(nextValue);
    if (this.chartInstance) {
      this.chartInstance.dispatchAction({
        type: 'legendToggleSelect',
        name: 'Collected',
      });
    }
  }

  toggleUnpaid(): void {
    const nextValue = !this.showUnpaid();
    this.showUnpaid.set(nextValue);
    if (this.chartInstance) {
      this.chartInstance.dispatchAction({
        type: 'legendToggleSelect',
        name: 'Unpaid',
      });
    }
  }

  toggleOverdue(): void {
    const nextValue = !this.showOverdue();
    this.showOverdue.set(nextValue);
    if (this.chartInstance) {
      this.chartInstance.dispatchAction({
        type: 'legendToggleSelect',
        name: 'Overdue',
      });
    }
  }

  onDateRangeChange(start: Date | null, end: Date | null): void {
    this.dateRangeStart.set(start);
    this.dateRangeEnd.set(end);
    this.dateRangeChange.emit({ start, end });
    this.fetchChartData(start, end);
  }

  private fetchChartData(
    startDate: Date | null = this.dateRangeStart(),
    endDate: Date | null = this.dateRangeEnd(),
  ): void {
    if (!startDate || !endDate) {
      return;
    }

    this.isLoading.set(true);

    forkJoin({
      income: this.dashboardService.getAllPropertiesIncome(startDate, endDate),
      unpaid: this.dashboardService.getTotalRentOwed(startDate, endDate),
    }).subscribe({
      next: ({ income, unpaid }) => {
        this.updateChart(
          income.monthlyTotals,
          unpaid.monthlyUnpaidTotals,
          unpaid.monthlyOverdueTotals,
        );
        this.isLoading.set(false);
      },
      error: (error) => {
        this.isLoading.set(false);
        this.snackbarService.error(getErrorMessage(error, 'Could not load financial data.', 'You do not have permission to view financial reports.'));
      },
    });
  }

  private updateChart(
    incomeData: Array<{ month: string; total: string }>,
    unpaidData: Array<{ month: string; total: string }>,
    overdueData: Array<{ month: string; total: string }>,
  ): void {
    if (!this.chartInstance) {
      return;
    }

    this.chartData = { income: incomeData, unpaid: unpaidData, overdue: overdueData };
    const isDarkTheme = typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark-theme');
    const textColor = isDarkTheme ? '#8492a8' : '#464555';
    const axisLineColor = isDarkTheme ? '#26364b' : '#c7c4d8';
    const gridLineColor = isDarkTheme ? '#1d2b40' : '#e2e7ff';

    const months = incomeData.map(item => {
      const date = new Date(item.month + '-01');
      return date.toLocaleString('default', { month: 'short' });
    });

    const collectedValues = incomeData.map(item => parseFloat(item.total) / 1_000_000);
    const unpaidValues = unpaidData.map(item => parseFloat(item.total) / 1_000_000);
    const overdueValues = overdueData.map(item => parseFloat(item.total) / 1_000_000);

    const maxValue = Math.max(0, ...collectedValues, ...unpaidValues, ...overdueValues);
    const rawInterval = maxValue > 0 ? maxValue / 4 : 0.25;
    const intervalMagnitude = 10 ** Math.floor(Math.log10(rawInterval));
    const normalizedInterval = rawInterval / intervalMagnitude;
    const niceInterval = [1, 2, 2.5, 5, 10].find(
      value => value >= normalizedInterval,
    ) ?? 10;
    const yAxisInterval = niceInterval * intervalMagnitude;
    const yAxisMax = yAxisInterval * 4;

    const option: echarts.EChartsOption = {
      backgroundColor: 'transparent',
      animationDuration: 750,
      grid: {
        left: '2%',
        right: '2%',
        bottom: '12%',
        top: '12%',
        containLabel: true,
      },
      legend: {
        show: true,
        left: 'left',
        bottom: 4,
        itemWidth: 12,
        itemHeight: 12,
        itemGap: 20,
        textStyle: {
          color: textColor,
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 12,
          fontWeight: 500,
        },
        selected: {
          Collected: this.showCollected(),
          Unpaid: this.showUnpaid(),
          Overdue: this.showOverdue(),
        },
      },
      tooltip: {
        trigger: 'axis',
        axisPointer: {
          type: 'shadow',
          shadowStyle: {
            color: 'rgba(79, 70, 229, 0.04)',
          },
        },
        backgroundColor: '#0f172a',
        borderColor: '#1e293b',
        borderWidth: 1,
        padding: [10, 14],
        textStyle: {
          color: '#f8fafc',
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 12,
        },
        extraCssText:
          'box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.3), 0 8px 10px -6px rgba(0, 0, 0, 0.2); border-radius: 10px;',
        formatter: (params: any) => {
          if (!Array.isArray(params) || params.length === 0) {
            return '';
          }
          const month = params[0].name;
          let html = `<div style="font-weight: 700; margin-bottom: 6px; font-size: 13px; color: #ffffff;">${month} 2026</div>`;
          params.forEach((item: any) => {
            const marker = `<span style="display:inline-block;margin-right:6px;border-radius:9999px;width:8px;height:8px;background-color:${item.color};"></span>`;
            html += `<div style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:3px;font-size:12px;">
                <span style="color:#94a3b8;display:flex;align-items:center;">${marker}${item.seriesName}</span>
              <span style="font-weight:600;color:#f8fafc;">KES ${new Intl.NumberFormat('en-KE', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              }).format(Number(item.value) * 1_000_000)}</span>
            </div>`;
          });
          return html;
        },
      },
      toolbox: {
        feature: {
          magicType: { show: true, type: ['line', 'bar'] },
          saveAsImage: { show: true }
        }
      },
      xAxis: {
        type: 'category',
        data: months,
        axisTick: { show: false },
        axisLine: {
          lineStyle: {
            color: axisLineColor,
            opacity: 0.5,
          },
        },
        axisLabel: {
          color: textColor,
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 12,
          fontWeight: 500,
          margin: 12,
        },
      },
      yAxis: {
        type: 'value',
        name: 'KES millions',
        nameLocation: 'middle',
        nameGap: 42,
        nameTextStyle: {
          color: textColor,
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 11,
        },
        max: yAxisMax,
        interval: yAxisInterval,
        splitLine: {
          lineStyle: {
            type: 'dashed',
            color: gridLineColor,
            opacity: 0.8,
          },
        },
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          formatter: '{value}',
          color: textColor,
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 11,
          fontWeight: 500,
          margin: 8,
        },
      },
      series: [
        {
          name: 'Collected',
          type: 'bar',
          barWidth: 20,
          barGap: '30%',
          itemStyle: {
            color: isDarkTheme ? '#3b82f6' : '#4f46e5',
            borderRadius: [6, 6, 0, 0],
          },
          emphasis: {
            itemStyle: {
              color: isDarkTheme ? '#2563eb' : '#3525cd',
            },
          },
          data: collectedValues,
        },
        {
          name: 'Unpaid',
          type: 'bar',
          barWidth: 20,
          itemStyle: {
            color: isDarkTheme ? '#fbbf24' : '#f59e0b',
            borderRadius: [6, 6, 0, 0],
          },
          emphasis: {
            itemStyle: {
              color: isDarkTheme ? '#f59e0b' : '#d97706',
            },
          },
          data: unpaidValues,
        },
        {
          name: 'Overdue',
          type: 'bar',
          barWidth: 20,
          itemStyle: {
            color: isDarkTheme ? '#f87171' : '#f43f5e',
            borderRadius: [6, 6, 0, 0],
          },
          emphasis: {
            itemStyle: {
              color: isDarkTheme ? '#ef4444' : '#e11d48',
            },
          },
          data: overdueValues,
        },
      ],
    };

    this.chartInstance.setOption(option);
  }
}

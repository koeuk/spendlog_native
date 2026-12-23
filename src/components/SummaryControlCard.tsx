import { useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";

import { AmountEye } from "@/components/AmountEye";
import { ProgressBar } from "@/components/ProgressBar";
import { Txt } from "@/components/Txt";
import { useCardHidden, useMoney } from '@/store/amounts';
import { useCan } from '@/store/permissions';
import { useT } from "@/i18n";
import {
  useDashboardCardsStore,
  type SummaryCardId,
} from "@/store/dashboardCards";
import { radius } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import type { Dashboard, Money } from "@/types/api";
import { rgba } from '@/utils/color';
import { amountNumber } from '@/utils/money';

interface SummaryControlCardProps {
  data: Dashboard;
  negativeBalance: boolean;
  plannedSavings: boolean;
  topSource: { source: string; total: Money } | null;
  incomeTotal: number;
}

/**
 * A single unified card that contains and controls the summary cards
 * (Balance, Savings, Income) in one consolidated dashboard component.
 */
export function SummaryControlCard({
  data,
  negativeBalance,
  plannedSavings,
  topSource,
  incomeTotal,
}: SummaryControlCardProps) {
  const t = useT();
  // Each tile is masked by the switch for all amounts or by its own eye.
  const balanceMoney = useMoney("balance");
  const savingsMoney = useMoney("savings");
  const incomeMoney = useMoney("income");
  const owedMoney = useMoney("owed");
  const canSeeLending = useCan("borrowings.view");
  // A hidden balance should not give its sign away in red.
  const balanceHidden = useCardHidden("balance");
  const theme = useTheme();
  const router = useRouter();
  const cards = useDashboardCardsStore((state) => state.cards);
  // The lending tile only shows when there is lending data to show.
  const visibleCards = cards.filter(
    (c) => c.visible && c.id !== "today" && (c.id !== "owed" || (canSeeLending && Boolean(data.owed_to_me))),
  );
  if (visibleCards.length === 0) return null;

  const tileBg = theme.isDark ? theme.surface : "rgba(255, 255, 255, 0.9)";
  const tileBorder = theme.isDark
    ? "rgba(255, 255, 255, 0.08)"
    : "rgba(15, 23, 42, 0.06)";

  const pairs: SummaryCardId[][] = [];
  for (let i = 0; i < visibleCards.length; i += 2) {
    pairs.push(visibleCards.slice(i, i + 2).map((c) => c.id));
  }

  const renderTile = (id: SummaryCardId) => {
    switch (id) {
      case "balance":
        return (
          // The balance stands out on the accent, like the month card above.
          // Red would be lost on it, so a negative balance gets a red chip.
          <View
            key="balance"
            style={[
              styles.tile,
              { backgroundColor: theme.accent, borderColor: theme.accent },
            ]}
          >
            <View style={styles.rowBetween}>
              <Txt variant="label" color={rgba(theme.onAccent, 0.75)}>
                {t("Balance")}
              </Txt>
              <AmountEye card="balance" color={rgba(theme.onAccent, 0.75)} />
            </View>
            <View style={styles.amountRow}>
              <Txt
                variant="xl"
                color={theme.onAccent}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={styles.amountText}
              >
                {balanceMoney(data.balance, "signed")}
              </Txt>
              {negativeBalance && !balanceHidden ? (
                <View style={[styles.minusChip, { backgroundColor: theme.errorInk }]}>
                  <Txt variant="caption" weight="semibold" color="#FFFFFF">
                    {t("Overspent")}
                  </Txt>
                </View>
              ) : null}
            </View>
            <Txt variant="caption" color={rgba(theme.onAccent, 0.7)} numberOfLines={1}>
              {t("From last month")} {balanceMoney(data.carryover, "signed")}
            </Txt>
          </View>
        );
      case "savings":
        return (
          <View key="savings" style={styles.tilePress}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Savings")}
              onPress={() => router.push("/savings")}
              style={[
                styles.tile,
                { backgroundColor: tileBg, borderColor: tileBorder },
              ]}
            >
              <View style={styles.rowBetween}>
                <Txt variant="label" faint={0.6}>
                  {t("Savings")}
                </Txt>
                <View style={styles.tileActions}>
                  <View style={styles.eyeSpace} />
                  <ChevronRight size={16} color={theme.faint(0.3)} />
                </View>
              </View>
              <Txt variant="xl" numberOfLines={1} adjustsFontSizeToFit>
                {savingsMoney(data.savings.saved_this_month)}
              </Txt>
              <Txt variant="caption" faint={0.5} numberOfLines={1}>
                {t("Total saved")}{" "}
                {savingsMoney(data.savings.total_saved, "signed")}
              </Txt>
              {plannedSavings ? (
                <ProgressBar
                  percent={data.savings.percent}
                  color={theme.accent}
                  height={6}
                  border
                />
              ) : null}
            </Pressable>
            <View style={styles.tileEye}>
              <AmountEye card="savings" />
            </View>
          </View>
        );
      case "income":
        return (
          <View key="income" style={styles.tilePress}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Income")}
              onPress={() => router.push("/income")}
              style={[
                styles.tile,
                { backgroundColor: tileBg, borderColor: tileBorder },
              ]}
            >
              <View style={styles.rowBetween}>
                <Txt variant="label" faint={0.6}>
                  {t("Income")}
                </Txt>
                <View style={styles.tileActions}>
                  <View style={styles.eyeSpace} />
                  <ChevronRight size={16} color={theme.faint(0.3)} />
                </View>
              </View>
              <Txt variant="xl" numberOfLines={1} adjustsFontSizeToFit>
                {incomeMoney(data.income.total)}
              </Txt>
              {topSource ? (
                <Txt variant="caption" faint={0.5} numberOfLines={1}>
                  {t("Top source")} {topSource.source}
                </Txt>
              ) : null}
              {topSource && incomeTotal > 0 ? (
                <ProgressBar
                  percent={(amountNumber(topSource.total) / incomeTotal) * 100}
                  color={theme.accent}
                  height={6}
                  border
                />
              ) : null}
            </Pressable>
            <View style={styles.tileEye}>
              <AmountEye card="income" />
            </View>
          </View>
        );
      case "owed": {
        const owed = data.owed_to_me;
        if (!owed) return null;
        const owesNothing = amountNumber(owed.total) <= 0;
        return (
          <View key="owed" style={styles.tilePress}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Owed to me")}
              onPress={() => router.push("/lendings")}
              style={[
                styles.tile,
                { backgroundColor: tileBg, borderColor: tileBorder },
              ]}
            >
              <View style={styles.rowBetween}>
                <Txt variant="label" faint={0.6}>
                  {t("Owed to me")}
                </Txt>
                <View style={styles.tileActions}>
                  <View style={styles.eyeSpace} />
                  <ChevronRight size={16} color={theme.faint(0.3)} />
                </View>
              </View>
              <Txt
                variant="xl"
                color={owesNothing ? theme.text : theme.accent}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {owedMoney(owed.total)}
              </Txt>
              <Txt
                variant="caption"
                color={owed.overdue_count > 0 ? theme.errorInk : theme.faint(0.5)}
                numberOfLines={1}
              >
                {owesNothing
                  ? t("Nobody owes you money right now.")
                  : owed.overdue_count > 0
                    ? t(":count loan(s) are late paying you back.", { count: owed.overdue_count })
                    : owed.people_count === 1
                      ? t("From 1 person")
                      : t("From :count people", { count: owed.people_count })}
              </Txt>
            </Pressable>
            <View style={styles.tileEye}>
              <AmountEye card="owed" />
            </View>
          </View>
        );
      }
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTitles}>
          <Txt variant="heading">{t("Card summary")}</Txt>
          <Txt variant="label" faint={0.55}>
            {t("Overview of your cash flow")}
          </Txt>
        </View>
      </View>

      <View style={styles.tilesContainer}>
        {pairs.map((pair, pIdx) => (
          <View key={pIdx} style={styles.tilePair}>
            {pair.map((id) => renderTile(id))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerTitles: {
    flex: 1,
    gap: 2,
  },
  tilesContainer: {
    gap: 10,
  },
  tilePair: {
    flexDirection: "row",
    gap: 10,
  },
  tilePress: {
    flex: 1,
  },
  // Keep the eye beside the navigation button in the tree, over its reserved space.
  tileEye: {
    position: "absolute",
    top: 12,
    right: 34,
  },
  eyeSpace: {
    width: 20,
    height: 20,
  },
  tile: {
    flex: 1,
    padding: 12,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
    justifyContent: "center",
  },
  amountRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  amountText: {
    flexShrink: 1,
  },
  minusChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  tileActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
});

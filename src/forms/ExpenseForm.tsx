import { Camera, Plus, Sparkles, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import { apiErrorMessage } from "@/api/client";
import { draftExpense, uploadReceipt } from "@/api/endpoints/expenses";
import { Txt } from "@/components/Txt";
import { CategoryBadge } from "@/components/CategoryBadge";
import { DateField } from "@/components/DateField";
import { FormActions } from "@/components/FormActions";
import { FormScreen } from "@/components/FormScreen";
import { Input } from "@/components/Input";
import { MoneyInput } from "@/components/MoneyInput";
import { OptionPicker } from "@/components/OptionPicker";
import { PillButton } from "@/components/PillButton";
import { useCategories } from "@/hooks/categories";
import { useDeleteExpense, useSaveExpense } from "@/hooks/expenses";
import { useForm } from "@/hooks/useForm";
import { useMoneySettings } from "@/hooks/useMoneySettings";
import { useT } from "@/i18n";
import { useCan } from "@/store/permissions";
import { toast } from "@/store/toast";
import type { Currency, Expense } from "@/types/api";
import { confirm } from "@/utils/confirm";
import { pickImage } from "@/utils/pickImage";
import { parseQuickEntry } from "@/utils/quickEntry";
import { isFutureYmd, todayYmd } from "@/utils/dates";
import { amountNumber } from "@/utils/money";

interface ExpenseFormProps {
  title: string;
  /** The row being edited, or null for a new one. */
  expense: Expense | null;
  /** Called once the row is saved or deleted; the page leaves. */
  onDone: () => void;
}

/**
 * Add or edit one expense. The page frame lives here rather than in the route
 * so Save and Delete can sit in the pinned footer while the state they read —
 * what is submitting, what is being deleted — stays with the form that owns it.
 */
export function ExpenseForm({ title, expense, onDone }: ExpenseFormProps) {
  const t = useT();
  const money = useMoneySettings();
  // AUDIT #2: adding a category while logging follows `categories.create`, not the admin role.
  const canCreateCategory = useCan('categories.create');
  const { data: categories = [] } = useCategories();
  const save = useSaveExpense();
  const remove = useDeleteExpense();
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(expense?.receipt_url ?? null);
  const [uploading, setUploading] = useState(false);
  const [quick, setQuick] = useState("");
  const [reading, setReading] = useState(false);
  const form = useForm({
    item: expense?.item ?? "",
    price: expense?.price ?? "",
    // A stored amount is dollars; a fresh one starts on the admin's default.
    currency: (expense ? "USD" : money.default_currency) as Currency,
    category_uuid: expense?.category?.uuid ?? null,
    new_category: "",
    spent_on: expense?.spent_on ?? todayYmd(),
  });

  const submit = () =>
    form.submit(
      async () => {
        const { item, price, currency, category_uuid, new_category, spent_on } =
          form.values;
        await save.mutateAsync({
          uuid: expense?.uuid,
          payload: {
            item: item.trim(),
            price,
            currency,
            spent_on,
            receipt_url: receiptUrl,
            ...(creatingCategory
              ? { new_category: new_category.trim() }
              : { category_uuid: category_uuid ?? undefined }),
          },
        });
        toast(
          t(
            expense
              ? "Expense updated successfully."
              : "Expense added successfully.",
          ),
          "success",
        );
        onDone();
      },
      () => ({
        item: form.values.item.trim() ? undefined : t("Name the item."),
        price:
          amountNumber(form.values.price) > 0
            ? undefined
            : t("Enter an amount."),
        category_uuid:
          creatingCategory || form.values.category_uuid
            ? undefined
            : t("Pick a category."),
        new_category:
          creatingCategory && !form.values.new_category.trim()
            ? t("Name the category.")
            : undefined,
        spent_on: !form.values.spent_on
          ? t("Pick a date.")
          : isFutureYmd(form.values.spent_on)
            ? t("The date cannot be in the future.")
            : undefined,
      }),
    );

  /** AI first (shared `expense-draft` function); the on-device reading if that is unavailable. */
  const fillFromText = async () => {
    const text = quick.trim();
    if (!text || reading) return;
    setReading(true);
    try {
      const draft = await draftExpense(text, form.values.currency).catch(() => null);
      const local = draft ?? parseQuickEntry(text, form.values.currency);
      if (!local) {
        toast(t("Describe one expense with an item and amount, e.g. coffee 2.5"), "error");
        return;
      }
      form.set("item", local.item);
      form.set("price", local.price);
      form.set("currency", local.currency);
      if (local.spent_on) form.set("spent_on", local.spent_on);
      if (local.category_uuid) form.set("category_uuid", local.category_uuid);
      toast(t("Form filled. Check the details before saving."), "success");
    } finally {
      setReading(false);
    }
  };

  const attachReceipt = async () => {
    const file = await pickImage({ square: false });
    if (!file) return;
    setUploading(true);
    try {
      setReceiptUrl(await uploadReceipt({ uri: file.uri, name: file.name, mimeType: file.type }));
    } catch (error) {
      toast(t(apiErrorMessage(error)), "error");
    } finally {
      setUploading(false);
    }
  };

  const destroy = async () => {
    if (!expense) return;
    const ok = await confirm({
      title: t("Delete this expense?"),
      message: t("This cannot be undone."),
      confirmLabel: t("Delete"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(expense.uuid);
      toast(t("Expense deleted successfully."), "success");
      onDone();
    } catch (error) {
      toast(t(apiErrorMessage(error)), "error");
    }
  };

  return (
    <FormScreen
      title={title}
      footer={
        <FormActions
          saveLabel={t("Save")}
          onSave={submit}
          saving={form.submitting}
          deleteLabel={expense ? t("Delete") : undefined}
          onDelete={expense ? destroy : undefined}
          deleting={remove.isPending}
        />
      }
    >
      <View style={styles.form}>
        {!expense ? (
          <View style={styles.quick}>
            <Input
              label={t("Quick entry")}
              placeholder={t("e.g. coffee 2.5 or lunch 15000r")}
              value={quick}
              onChangeText={setQuick}
              returnKeyType="go"
              onSubmitEditing={fillFromText}
              left={<Sparkles size={18} color="#8B5CF6" />}
              right={
                <PillButton label={t("Fill")} variant="tonal" size="sm" onPress={fillFromText} loading={reading} />
              }
            />
          </View>
        ) : null}
        <Input
          label={t("Item")}
          value={form.values.item}
          onChangeText={(text) => form.set("item", text)}
          error={form.errors.item}
          autoFocus={!expense}
          returnKeyType="next"
        />
        <MoneyInput
          label={t("Price")}
          value={form.values.price}
          onChangeText={(text) => form.set("price", text)}
          currency={form.values.currency}
          onCurrencyChange={(currency) => form.set("currency", currency)}
          error={form.errors.price}
        />
        {creatingCategory ? (
          <Input
            label={t("New category")}
            value={form.values.new_category}
            onChangeText={(text) => form.set("new_category", text)}
            error={form.errors.new_category}
            autoFocus
            right={
              <PillButton
                label={t("Cancel")}
                variant="ghost"
                size="sm"
                onPress={() => setCreatingCategory(false)}
              />
            }
          />
        ) : (
          <OptionPicker
            label={t("Category")}
            placeholder={t("Pick a category")}
            value={form.values.category_uuid}
            onChange={(value) => form.set("category_uuid", value)}
            error={form.errors.category_uuid}
            options={categories.map((category) => ({
              value: category.uuid,
              label: category.name,
              leading: (
                <CategoryBadge
                  color={category.color}
                  icon={category.icon}
                  size={34}
                />
              ),
            }))}
            footer={
              canCreateCategory ? (
                <PillButton
                  label={t("New category")}
                  icon={Plus}
                  variant="tonal"
                  size="sm"
                  onPress={() => setCreatingCategory(true)}
                  style={styles.footerButton}
                />
              ) : undefined
            }
          />
        )}
        <DateField
          label={t("Date")}
          value={form.values.spent_on}
          onChange={(value) => form.set("spent_on", value ?? "")}
          maximumDate={new Date()}
          error={form.errors.spent_on}
        />
        <View style={styles.receipt}>
          <Txt variant="label" faint={0.7} style={styles.receiptLabel}>
            {t("Receipt")}
          </Txt>
          {receiptUrl ? (
            <View style={styles.receiptRow}>
              <Image source={{ uri: receiptUrl }} style={styles.receiptImage} accessibilityLabel={t("Receipt photo")} />
              <View style={styles.receiptButtons}>
                <PillButton label={t("Replace")} icon={Camera} variant="tonal" size="sm" onPress={attachReceipt} loading={uploading} />
                <PillButton label={t("Remove")} icon={Trash2} variant="ghost" size="sm" onPress={() => setReceiptUrl(null)} />
              </View>
            </View>
          ) : (
            <PillButton label={t("Attach a receipt photo")} icon={Camera} variant="tonal" size="sm" onPress={attachReceipt} loading={uploading} />
          )}
        </View>
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 4 },
  footerButton: { marginTop: 16 },
  save: { marginTop: 4 },
  quick: { marginBottom: 8 },
  receipt: { gap: 8, marginTop: 8 },
  receiptLabel: { marginLeft: 12 },
  receiptRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  receiptImage: { width: 72, height: 96, borderRadius: 12 },
  receiptButtons: { flex: 1, gap: 8, alignItems: "flex-start" },
});

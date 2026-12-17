import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Button,
  Card,
  Divider,
  Drawer,
  Empty,
  List,
  Modal,
  Segmented,
  Space,
  Spin,
  Steps,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  notification,
} from 'antd';
import {
  ClockCircleOutlined,
  CoffeeOutlined,
  HomeOutlined,
  PauseCircleOutlined,
  PieChartOutlined,
  ReloadOutlined,
  SettingOutlined,
  ShopOutlined,
  TableOutlined,
  WifiOutlined,
} from '@ant-design/icons';
import type {
  CartItem,
  CartModifier,
  PosCategory,
  PosClientSummary,
  PosCrmDefaults,
  PosEntity,
  PosLoyalty,
  PosOrder,
  PosProduct,
  PosShift,
  PosTable,
  SalePaymentLine,
} from './types';
import { posApi, posOffline, type QueuedSale } from './posApi';
import { request } from '@/request';
import { usePosMedia } from './usePosMedia';
import { useSelector } from 'react-redux';
import { selectCompanySettings, selectMoneyFormat } from '@/redux/settings/selectors';
import {
  buildCartItemKey,
  cartCount,
  cartQuantityForProduct,
  cartSubtotal,
  computeTotals,
  formatMoney,
  formatPosDateTime,
  maxOrderableQuantity,
  orderTypeLabel,
  resolvePosCurrency,
  round2,
} from './utils';
import CatalogPane from './components/CatalogPane';
import ModifierModal from './components/ModifierModal';
import CartPanel from './components/CartPanel';
import CheckoutDrawer from './components/CheckoutDrawer';
import ReceiptModal, { type SaleResult } from './components/ReceiptModal';
import TablePicker from './components/TablePicker';
import ShiftDrawer from './components/ShiftDrawer';
import PreviousOrdersDrawer from './components/PreviousOrdersDrawer';
import OrderDetailModal from './components/OrderDetailModal';
import OrderHistoryPanel from './components/OrderHistoryPanel';
import PosSettingsDrawer from './components/PosSettingsDrawer';

const { Text, Title } = Typography;

const POS: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const media = usePosMedia();
  const [searchParams] = useSearchParams();
  const appliedTableParam = useRef<string | null>(null);

  const [pos, setPos] = useState<PosEntity | null>(null);
  const [crmDefaults, setCrmDefaults] = useState<PosCrmDefaults | null>(null);
  const [menu, setMenu] = useState<PosCategory[]>([]);
  const [tables, setTables] = useState<PosTable[]>([]);
  const [openShift, setOpenShift] = useState<PosShift | null>(null);
  const [shiftHistory, setShiftHistory] = useState<PosShift[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('__all__');
  const [search, setSearch] = useState('');
  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>('dine_in');
  const initializedOrderTypeRef = useRef(false);
  const [tableId, setTableId] = useState<string | undefined>();

  const [rightPanelTab, setRightPanelTab] = useState<'current' | 'history'>('current');
  const [historyOrders, setHistoryOrders] = useState<PosOrder[]>([]);

  const [tip, setTip] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [redeemReward, setRedeemReward] = useState(false);
  const [customerId, setCustomerId] = useState<string | undefined>();
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerType, setCustomerType] = useState<'retail' | 'wholesale' | undefined>();
  const [notes, setNotes] = useState('');
  const [loyalty, setLoyalty] = useState<PosLoyalty | null>(null);

  const [modifierProduct, setModifierProduct] = useState<PosProduct | null>(null);
  const [editingItem, setEditingItem] = useState<CartItem | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [receipt, setReceipt] = useState<SaleResult | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const [shiftOpen, setShiftOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [offlineModalOpen, setOfflineModalOpen] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<QueuedSale[]>(() => posOffline.list());
  const [previousOpen, setPreviousOpen] = useState(false);
  const [previousOrders, setPreviousOrders] = useState<PosOrder[]>([]);
  const [heldOrders, setHeldOrders] = useState<PosOrder[]>([]);
  const [previousActiveKey, setPreviousActiveKey] = useState<'open' | 'history'>('open');
  const [viewOpen, setViewOpen] = useState(false);
  const [viewOrder, setViewOrder] = useState<PosOrder | null>(null);
  const [tabletCartOpen, setTabletCartOpen] = useState(false);
  const [mobileStep, setMobileStep] = useState(0);
  const [shiftReport, setShiftReport] = useState<Record<string, number>>({});
  const [offlineCount, setOfflineCount] = useState(posOffline.count());
  const [activeOrderId, setActiveOrderId] = useState<string | undefined>();
  const [activeOrderStatus, setActiveOrderStatus] = useState<PosOrder['status'] | undefined>();

  const ticketLocked =
    Boolean(activeOrderId) &&
    (activeOrderStatus === 'preparing' || activeOrderStatus === 'ready' || activeOrderStatus === 'served');

  const moneyFormat = useSelector(selectMoneyFormat);
  const companySettings = useSelector(selectCompanySettings);
  const currency = resolvePosCurrency(pos?.config?.currency, moneyFormat);
  const taxRate =
    pos?.config?.useCrmDefaultTax !== false &&
    (Number(pos?.config?.taxRate) || 0) === 0 &&
    (crmDefaults?.taxRate || 0) > 0
      ? crmDefaults!.taxRate
      : Number(pos?.config?.taxRate) || 0;
  const serviceChargeRate = Number(pos?.config?.serviceChargeRate) || 0;
  const enableTips = pos?.config?.enableTips !== false;
  const requireCustomer = Boolean(pos?.config?.requireCustomer);
  const useProductTax = pos?.config?.useProductTax !== false;

  const rewardDiscountPreview = useMemo(() => {
    if (!redeemReward || !loyalty || (loyalty.rewardsAvailable || 0) < 1 || cart.length === 0) return 0;
    const sub = cartSubtotal(cart);
    const configured = Number(pos?.config?.loyaltyRewardAmount) || 0;
    const lowest = Math.min(...cart.map((item) => item.unitPrice));
    return configured > 0 ? Math.min(configured, sub) : Math.min(Math.max(0, lowest), sub);
  }, [redeemReward, loyalty, cart, pos?.config?.loyaltyRewardAmount]);

  const totals = useMemo(
    () =>
      computeTotals(cart, {
        taxRate,
        serviceChargeRate,
        discount: discount + rewardDiscountPreview,
        tip: enableTips ? tip : 0,
        useProductTax,
      }),
    [cart, taxRate, serviceChargeRate, discount, rewardDiscountPreview, tip, enableTips, useProductTax]
  );

  const productById = useMemo(() => {
    const map = new Map<string, PosProduct>();
    for (const cat of menu) {
      for (const product of cat.products) {
        map.set(product._id, product);
      }
    }
    return map;
  }, [menu]);

  const cartQtyByProduct = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of cart) {
      counts[item.product._id] = (counts[item.product._id] || 0) + item.quantity;
    }
    return counts;
  }, [cart]);

  const fetchData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [data, held, completed] = await Promise.all([
        posApi.getMenu(id),
        posApi.listOrdersQuery(id, { status: 'held,open,preparing', limit: 50 }).catch(() => [] as PosOrder[]),
        posApi.listOrdersQuery(id, { status: 'completed,served,ready', limit: 50 }).catch(() => [] as PosOrder[]),
      ]);
      setPos(data.pos);
      setCrmDefaults(data.crmDefaults || null);
      setMenu(data.menu || []);
      setTables(data.tables || []);
      setOpenShift(data.openShift || null);
      setHeldOrders(held);
      setHistoryOrders(completed);
      if (!initializedOrderTypeRef.current && data.pos) {
        initializedOrderTypeRef.current = true;
        if (data.pos.type === 'retail' || data.pos.type === 'custom') {
          setOrderType('takeaway');
        }
      }
    } catch (error) {
      notification.error({ message: 'Failed to load POS', description: (error as Error).message });
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadHistoryOrders = useCallback(async () => {
    if (!id) return;
    try {
      const orders = await posApi.listOrdersQuery(id, { status: 'completed,served,ready', limit: 50 });
      setHistoryOrders(orders);
    } catch {
      setHistoryOrders([]);
    }
  }, [id]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Honor a table selection passed from the floor-plan page (apply once).
  useEffect(() => {
    const tableParam = searchParams.get('table');
    if (!tableParam) return;
    if (appliedTableParam.current === tableParam) return;
    const matched = tables.find((table) => table._id === tableParam);
    if (matched) {
      appliedTableParam.current = tableParam;
      setTableId(tableParam);
      setOrderType('dine_in');
      const currentOrderRef =
        typeof matched.currentOrder === 'string' ? matched.currentOrder : matched.currentOrder?._id;
      if (id && currentOrderRef) {
        posApi
          .readOrder(id, currentOrderRef)
          .then((order) => {
            if (order && !['completed', 'cancelled'].includes(order.status)) {
              resumeOrder(order);
            }
          })
          .catch(() => {
            // Keep selected table ready for new items if current order fails to load.
          });
      }
    }
  }, [searchParams, tables, id]);

  // Offline queue: flush when connectivity returns.
  useEffect(() => {
    const sync = async () => {
      if (posOffline.count() === 0) return;
      const result = await posOffline.flush();
      setOfflineCount(result.remaining);
      setOfflineQueue(posOffline.list());
      if (result.synced > 0) {
        notification.success({ message: `Synced ${result.synced} offline sale(s)` });
        fetchData();
      }
      if (result.failed > 0) {
        notification.warning({
          message: `${result.failed} offline sale(s) need attention`,
          description: 'Click the queued badge in the header to review or retry.',
        });
      }
    };
    sync();
    window.addEventListener('online', sync);
    return () => window.removeEventListener('online', sync);
  }, [fetchData]);

  const tableLabel = useMemo(() => {
    const table = tables.find((entry) => entry._id === tableId);
    return table?.name;
  }, [tables, tableId]);

  const hydrateProduct = (product: PosProduct): PosProduct => productById.get(product._id) || product;

  const addLine = (product: PosProduct, quantity: number, modifiers: CartModifier[], note: string, replaceKey?: string) => {
    const liveProduct = hydrateProduct(product);
    const maxAllowed = maxOrderableQuantity(liveProduct);
    const otherQty = cartQuantityForProduct(cart, liveProduct._id, replaceKey);
    const existingSameKeyQty = !replaceKey
      ? cart.find((item) => item.key === buildCartItemKey(liveProduct._id, modifiers, note))?.quantity || 0
      : 0;
    const requestedTotal = otherQty + quantity;
    if (requestedTotal > maxAllowed) {
      const remaining = Math.max(0, maxAllowed - otherQty);
      notification.warning({
        message: 'Stock limit reached',
        description:
          remaining > 0
            ? `Only ${remaining} more unit(s) of "${liveProduct.name}" available.`
            : `"${liveProduct.name}" has reached maximum available stock (${maxAllowed}).`,
      });
      if (!replaceKey && existingSameKeyQty >= 0 && remaining <= 0) return;
      quantity = Math.max(1, remaining);
      if (otherQty + quantity > maxAllowed) return;
    }

    const unitPrice = round2(liveProduct.price + modifiers.reduce((sum, m) => sum + (Number(m.priceDelta) || 0), 0));
    const key = buildCartItemKey(liveProduct._id, modifiers, note);
    setCart((prev) => {
      if (replaceKey) {
        return prev.map((item) =>
          item.key === replaceKey ? { ...item, product: liveProduct, quantity, modifiers, note, unitPrice, key } : item
        );
      }
      const existing = prev.find((item) => item.key === key);
      if (existing) {
        return prev.map((item) =>
          item.key === key ? { ...item, product: liveProduct, quantity: item.quantity + quantity } : item
        );
      }
      return [...prev, { key, product: liveProduct, quantity, modifiers, note, unitPrice }];
    });
  };

  const handleAddProduct = (product: PosProduct) => {
    if (ticketLocked) {
      notification.info({ message: 'Ticket sent to kitchen', description: 'Click Recall KOT to keep editing, or Start a new order.' });
      return;
    }
    const liveProduct = hydrateProduct(product);
    if (liveProduct.modifierGroups && liveProduct.modifierGroups.length > 0) {
      setEditingItem(null);
      setModifierProduct(liveProduct);
      return;
    }
    addLine(liveProduct, 1, [], '');
  };

  const handleEditItem = (item: CartItem) => {
    if (ticketLocked) {
      notification.info({ message: 'Ticket sent to kitchen', description: 'Click Recall KOT to unlock items for editing.' });
      return;
    }
    setEditingItem(item);
    setModifierProduct(hydrateProduct(item.product));
  };

  const handleModifierConfirm = (payload: {
    product: PosProduct;
    quantity: number;
    modifiers: CartModifier[];
    note: string;
  }) => {
    addLine(payload.product, payload.quantity, payload.modifiers, payload.note, editingItem?.key);
    setModifierProduct(null);
    setEditingItem(null);
  };

  const incItem = (item: CartItem) => {
    if (ticketLocked) return;
    const liveProduct = hydrateProduct(item.product);
    const maxAllowed = maxOrderableQuantity(liveProduct);
    const totalForProduct = cartQuantityForProduct(cart, liveProduct._id);
    if (totalForProduct + 1 > maxAllowed) {
      notification.warning({
        message: 'Stock limit reached',
        description: `Only ${maxAllowed} unit(s) of "${liveProduct.name}" available in stock.`,
      });
      return;
    }
    setCart((prev) => prev.map((entry) => (entry.key === item.key ? { ...entry, quantity: entry.quantity + 1 } : entry)));
  };
  const decItem = (item: CartItem) => {
    if (ticketLocked) return;
    setCart((prev) =>
      prev
        .map((entry) => (entry.key === item.key ? { ...entry, quantity: entry.quantity - 1 } : entry))
        .filter((entry) => entry.quantity > 0)
    );
  };
  const removeItem = (item: CartItem) => {
    if (ticketLocked) return;
    setCart((prev) => prev.filter((entry) => entry.key !== item.key));
  };
  const clearCart = () => {
    setCart([]);
    setTableId(undefined);
    setTip(0);
    setDiscount(0);
    setRedeemReward(false);
    setCustomerId(undefined);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerType(undefined);
    setNotes('');
    setLoyalty(null);
    setActiveOrderId(undefined);
    setActiveOrderStatus(undefined);
  };

  const buildItemsPayload = () =>
    cart.map((item) => ({
      productId: item.product._id,
      quantity: item.quantity,
      modifiers: item.modifiers,
      note: item.note,
    }));

  const handleHold = async () => {
    if (!id || cart.length === 0) return;
    setProcessing(true);
    try {
      await posApi.holdOrder(id, {
        orderId: activeOrderStatus === 'held' || activeOrderStatus === 'open' ? activeOrderId : undefined,
        orderType,
        tableId,
        reserveTable: false,
        customer: customerId,
        customerName,
        customerPhone,
        customerType,
        items: buildItemsPayload(),
        tip: enableTips ? tip : 0,
        discount,
        notes,
      });
      notification.success({ message: 'Order saved on hold — complete payment to send to Production.' });
      clearCart();
      setTabletCartOpen(false);
      fetchData();
    } catch (error) {
      notification.error({ message: 'Failed to hold order', description: (error as Error).message });
    } finally {
      setProcessing(false);
    }
  };

  const handleUnsend = async () => {
    if (!id || !activeOrderId) return;
    setProcessing(true);
    try {
      await posApi.updateOrderStatus(id, activeOrderId, { status: 'held', kitchenStatus: 'pending' });
      setActiveOrderStatus('held');
      notification.success({ message: 'Recalled from Production — you can now edit items on this order' });
      fetchData();
    } catch (error) {
      notification.error({ message: 'Failed to recall order', description: (error as Error).message });
    } finally {
      setProcessing(false);
    }
  };

  const handleConfirmSale = async (payment: {
    method: string;
    payments: SalePaymentLine[];
    cashTendered: number;
    redeemReward?: boolean;
  }) => {
    if (!id || cart.length === 0) return;
    const payload = {
      orderType,
      tableId,
      orderId: activeOrderId,
      customer: customerId,
      customerName,
      customerPhone,
      customerType,
      redeemReward: Boolean(payment.redeemReward ?? redeemReward),
      items: buildItemsPayload(),
      payments: payment.payments,
      paymentMethod: payment.method,
      cashTendered: payment.cashTendered,
      tip: enableTips ? tip : 0,
      discount,
      notes,
    };

    setProcessing(true);
    try {
      const result = await posApi.processSale(id, payload);
      setReceipt(result);
      setReceiptOpen(true);
      setCheckoutOpen(false);
      setTabletCartOpen(false);
      clearCart();
      setMobileStep(0);
      fetchData();
    } catch (error) {
      const offline = typeof navigator !== 'undefined' && !navigator.onLine;
      if (offline) {
        posOffline.enqueue(id, payload);
        setOfflineCount(posOffline.count());
        setOfflineQueue(posOffline.list());
        notification.warning({
          message: 'Saved offline',
          description: 'No connection. The sale is queued and will sync automatically.',
        });
        setCheckoutOpen(false);
        clearCart();
      } else {
        notification.error({ message: 'Sale failed', description: (error as Error).message });
      }
    } finally {
      setProcessing(false);
    }
  };

  const openHeldOrders = async () => {
    if (!id) return;
    setPreviousOpen(true);
    setPreviousActiveKey('open');
    try {
      const orders = await posApi.listOrdersQuery(id, { status: 'held,open,preparing,completed,served,ready', limit: 50 });
      setPreviousOrders(orders);
    } catch {
      setPreviousOrders([]);
    }
  };

  const mapOrderItemsToCart = (order: PosOrder, tag: string): CartItem[] =>
    (order.items || []).map((item, index) => {
      const productId = typeof item.product === 'string' ? item.product : item.product?._id || `tmp-${index}`;
      const liveProduct = productById.get(productId);
      const modifiers = (item.modifiers || []).map((m) => ({
        group: m.group || '',
        option: m.option || '',
        priceDelta: Number(m.priceDelta) || 0,
      }));
      return {
        key: `${buildCartItemKey(productId, modifiers, item.note)}|${tag}-${index}`,
        product: liveProduct || {
          _id: productId,
          name: item.itemName,
          price: item.basePrice ?? item.price,
          taxRate: item.taxRate,
        },
        quantity: item.quantity,
        modifiers,
        note: item.note || '',
        unitPrice: item.price,
      };
    });

  const resumeOrder = async (order: PosOrder) => {
    if (!id) return;
    if (order.status === 'completed' || order.status === 'cancelled') {
      handleEditPreviousOrder(order);
      return;
    }

    setActiveOrderId(order._id);
    setActiveOrderStatus(order.status);
    setCart(mapOrderItemsToCart(order, 'res'));
    setOrderType(order.orderType || 'dine_in');
    setTableId(typeof order.table === 'string' ? order.table : order.table?._id);
    setCustomerId(order.customer?._id);
    setCustomerName(order.customer?.name || '');
    setCustomerPhone(order.customer?.phone || '');
    setCustomerType(undefined);
    setNotes(order.notes || '');
    setTip(order.tip || 0);
    setDiscount(order.discount || 0);
    setRedeemReward(false);
    setPreviousOpen(false);
    setMobileStep(1);
    if (order.customer?.phone) {
      lookupLoyalty(order.customer.phone, true);
    }
  };

  const cancelHeld = async (order: PosOrder) => {
    if (!id) return;
    try {
      await posApi.cancelOrder(id, order._id);
      setPreviousOrders((prev) => prev.filter((entry) => entry._id !== order._id));
      setHeldOrders((prev) => prev.filter((entry) => entry._id !== order._id));
      if (activeOrderId === order._id) clearCart();
      notification.success({ message: 'Order cancelled' });
      fetchData();
    } catch (error) {
      notification.error({ message: 'Failed to cancel order', description: (error as Error).message });
      throw error;
    }
  };

  const openPreviousOrders = async () => {
    if (!id) return;
    setPreviousOpen(true);
    setPreviousActiveKey('history');
    try {
      const orders = await posApi.listOrdersQuery(id, { status: 'held,open,preparing,completed,served,ready', limit: 50 });
      setPreviousOrders(orders);
    } catch {
      setPreviousOrders([]);
    }
  };

  const handleViewOrder = (order: PosOrder) => {
    setViewOrder(order);
    setViewOpen(true);
  };

  const handleEditPreviousOrder = async (order: PosOrder) => {
    if (!id) return;
    // Open tabs/KOTs resume in place; completed bills clone into a fresh editable cart.
    if (order.status !== 'completed' && order.status !== 'cancelled') {
      setViewOpen(false);
      await resumeOrder(order);
      return;
    }

    setActiveOrderId(undefined);
    setActiveOrderStatus(undefined);
    setCart(mapOrderItemsToCart(order, 'dup'));
    setOrderType(order.orderType || (pos?.type === 'retail' ? 'takeaway' : 'dine_in'));
    setTableId(undefined);
    setCustomerId(order.customer?._id);
    setCustomerName(order.customer?.name || '');
    setCustomerPhone(order.customer?.phone || '');
    setCustomerType(undefined);
    setNotes(order.notes || '');
    setTip(order.tip || 0);
    setDiscount(order.discount || 0);
    setRedeemReward(false);
    setPreviousOpen(false);
    setViewOpen(false);
    setMobileStep(1);
    notification.info({
      message: 'Items loaded into a new draft',
      description: 'Original settled bill stays untouched. Review items and Charge when ready.',
    });
  };

  const handleCancelPreviousOrder = async (order: PosOrder) => {
    if (!id) return;
    try {
      await posApi.cancelOrder(id, order._id);
      setPreviousOrders((prev) => prev.filter((entry) => entry._id !== order._id));
      setHistoryOrders((prev) => prev.filter((entry) => entry._id !== order._id));
      setHeldOrders((prev) => prev.filter((entry) => entry._id !== order._id));
      setViewOpen(false);
      fetchData();
      notification.success({
        message: order.status === 'completed' ? 'Order voided & stock restored' : 'Order cancelled',
      });
    } catch (error) {
      notification.error({ message: 'Failed to cancel order', description: (error as Error).message });
    }
  };

  const handleSelectClient = async (selectedClientId?: string) => {
    setCustomerId(selectedClientId);
    if (!selectedClientId) {
      setCustomerName('');
      setCustomerPhone('');
      setCustomerType(undefined);
      setLoyalty(null);
      setRedeemReward(false);
      return;
    }
    try {
      const response = await request.read({ entity: 'client', id: selectedClientId });
      const client = response?.result as PosClientSummary | undefined;
      if (client) {
        setCustomerName(client.name || '');
        setCustomerPhone(client.phone || '');
        setCustomerType(client.customerType || 'retail');
        if (id && (client.phone || client.name)) {
          await lookupLoyalty(client.phone || client.name || '', true);
        }
      }
    } catch {
      // Ignore read errors; manual customer fields stay editable.
    }
  };

  const handleQuickClientCreated = (client: PosClientSummary) => {
    setCustomerId(client._id);
    setCustomerName(client.name || '');
    setCustomerPhone(client.phone || '');
    setCustomerType(client.customerType || 'retail');
    setLoyalty(
      client.phone
        ? {
            _id: client._id,
            name: client.name,
            phone: client.phone,
            stamps: 0,
            rewardThreshold: 9,
            rewardsAvailable: 0,
          }
        : null
    );
  };

  const lookupLoyalty = async (query: string, silent = false) => {
    if (!id || !query) return;
    try {
      const result = await posApi.lookupCustomer(id, query);
      if (result.client?._id) {
        setCustomerId(result.client._id);
        setCustomerType(result.client.customerType || 'retail');
      }
      const found = result.loyalty || null;
      if (found || result.client) {
        setLoyalty(
          found || {
            _id: result.client?._id,
            name: result.client?.name,
            phone: result.client?.phone,
            stamps: 0,
            rewardThreshold: 9,
            rewardsAvailable: 0,
          }
        );
        if (found?.name || result.client?.name) {
          setCustomerName(found?.name || result.client?.name || '');
        }
        if (found?.phone || result.client?.phone) {
          setCustomerPhone(found?.phone || result.client?.phone || '');
        }
        if (!silent) {
          notification.success({ message: `Found ${found?.name || result.client?.name || 'customer'}` });
        }
      } else {
        setLoyalty(null);
        if (!silent) {
          notification.info({ message: 'No customer found. A new loyalty card will be created on checkout.' });
        }
      }
    } catch (error) {
      if (!silent) {
        notification.error({ message: 'Lookup failed', description: (error as Error).message });
      }
    }
  };

  const openShiftDrawer = async () => {
    setShiftOpen(true);
    if (!id) return;
    try {
      const [report, shifts] = await Promise.all([
        posApi.getShiftReport(id),
        posApi.listShifts(id).catch(() => [] as PosShift[]),
      ]);
      setOpenShift(report.openShift);
      setShiftReport(report.live || {});
      setShiftHistory(shifts);
    } catch {
      setShiftReport({});
    }
  };

  const doOpenShift = async (openingFloat: number) => {
    if (!id) return;
    setProcessing(true);
    try {
      const shift = await posApi.openShift(id, openingFloat);
      setOpenShift(shift);
      notification.success({ message: 'Shift started' });
      setShiftOpen(false);
    } catch (error) {
      notification.error({ message: 'Failed to open shift', description: (error as Error).message });
    } finally {
      setProcessing(false);
    }
  };

  const doCloseShift = async (closingCash: number) => {
    if (!id || !openShift) return;
    setProcessing(true);
    try {
      const shift = await posApi.closeShift(id, openShift._id, closingCash);
      setOpenShift(null);
      setShiftOpen(false);
      Modal.success({
        title: 'Shift closed & cash tallied',
        width: 440,
        content: (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Orders settled:</span>
              <strong>{shift.orders || 0}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Total sales:</span>
              <strong>{formatMoney(shift.totalSales || 0, currency)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Opening cash balance:</span>
              <span>{formatMoney(shift.openingFloat || 0, currency)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Cash sales:</span>
              <span>{formatMoney(shift.cashSales || 0, currency)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Card sales:</span>
              <span>{formatMoney(shift.cardSales || 0, currency)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>UPI / Mobile sales:</span>
              <span>{formatMoney(shift.mobileSales || 0, currency)}</span>
            </div>
            {(shift.otherSales || 0) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Other sales:</span>
                <span>{formatMoney(shift.otherSales || 0, currency)}</span>
              </div>
            )}
            {(shift.discounts || 0) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Discounts given:</span>
                <span>-{formatMoney(shift.discounts || 0, currency)}</span>
              </div>
            )}
            {(shift.tips || 0) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Tips collected:</span>
                <span>{formatMoney(shift.tips || 0, currency)}</span>
              </div>
            )}
            <Divider style={{ margin: '6px 0' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Expected cash balance:</span>
              <strong>{formatMoney(shift.expectedCash || 0, currency)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Closing cash count:</span>
              <strong>{formatMoney(shift.closingCash || 0, currency)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Cash difference:</span>
              <strong style={{ color: (shift.difference || 0) < 0 ? '#cf1322' : '#389e0d' }}>
                {formatMoney(shift.difference || 0, currency)}
              </strong>
            </div>
          </div>
        ),
      });
    } catch (error) {
      notification.error({ message: 'Failed to close shift', description: (error as Error).message });
    } finally {
      setProcessing(false);
    }
  };

  const initialize = async (type: string) => {
    if (!id) return;
    setProcessing(true);
    try {
      await posApi.initializeSample(id, type);
      notification.success({ message: 'Sample menu created' });
      fetchData();
    } catch (error) {
      notification.error({ message: 'Failed to initialise', description: (error as Error).message });
    } finally {
      setProcessing(false);
    }
  };

  const handleNewOrder = () => {
    setReceiptOpen(false);
    setReceipt(null);
    setMobileStep(0);
    fetchData();
  };

  const cartProps = {
    cart,
    totals,
    currency,
    orderType,
    posType: pos?.type,
    tableLabel,
    customerLabel: customerName || undefined,
    loyalty,
    onInc: incItem,
    onDec: decItem,
    onRemove: removeItem,
    onEdit: handleEditItem,
    onClear: clearCart,
    onCheckout: () => setCheckoutOpen(true),
    onHold: handleHold,
    sentToKitchen: ticketLocked,
    onUnsend: handleUnsend,
    processing,
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', height: '70vh', alignItems: 'center', justifyContent: 'center' }}>
        <Spin size="large" tip="Loading POS…" />
      </div>
    );
  }

  if (!pos) {
    return (
      <div style={{ padding: 24 }}>
        <Empty description="POS not found">
          <Button type="primary" onClick={() => navigate('/pos')}>
            Back to POS list
          </Button>
        </Empty>
      </div>
    );
  }

  if (menu.length === 0) {
    return (
      <div style={{ padding: 24, maxWidth: 720, margin: '0 auto' }}>
        <Card style={{ borderRadius: 14 }}>
          <Title level={3} style={{ marginTop: 0 }}>
            {pos.name} is empty
          </Title>
          <Text type="secondary">Initialise a sample menu to start selling, or add products under Products.</Text>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 20 }}>
            <Button type="primary" size="large" icon={<CoffeeOutlined />} loading={processing} onClick={() => initialize('coffee_shop')}>
              ☕ Coffee shop menu
            </Button>
            <Button type="primary" size="large" icon={<PieChartOutlined />} loading={processing} onClick={() => initialize('pizza')}>
              🍕 Pizza menu
            </Button>
            <Button size="large" onClick={() => navigate('/product')}>
              Manage products
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const storeTypeBadge =
    pos.type === 'pizza'
      ? { color: 'red', label: '🍕 Pizza' }
      : pos.type === 'coffee_shop'
        ? { color: 'orange', label: '☕ Café' }
        : pos.type === 'restaurant'
          ? { color: 'volcano', label: '🍽️ Restaurant' }
          : pos.type === 'retail'
            ? { color: 'blue', label: '🛍️ Retail' }
            : { color: 'purple', label: '🏪 Store' };

  const isDesktop = media === 'desktop';
  const headerButtonStyle: React.CSSProperties = {
    background: '#1d2f57',
    color: '#fff',
    borderColor: '#2b3f6b',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    height: 30,
    paddingInline: 9,
    fontSize: 13,
  };

  const header = (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: isDesktop ? 8 : 10,
        padding: isDesktop ? '8px 12px' : '8px 14px',
        minHeight: 48,
        background: '#0b1b3a',
        color: '#fff',
        flexWrap: isDesktop ? 'nowrap' : 'wrap',
        flexShrink: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          flexWrap: isDesktop ? 'nowrap' : 'wrap',
          minWidth: 0,
        }}
      >
        <Tooltip title="Back to POS list">
          <Button
            type="text"
            size="small"
            style={{ color: '#fff', paddingInline: 4, display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}
            icon={<HomeOutlined />}
            onClick={() => navigate('/pos')}
          />
        </Tooltip>
        <Text
          strong
          title={pos.name}
          style={{
            color: '#fff',
            fontSize: 14,
            lineHeight: 1.2,
            maxWidth: isDesktop ? 140 : undefined,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {pos.name}
        </Text>
        <Tag color={storeTypeBadge.color} style={{ marginInlineEnd: 0, paddingInline: 6, flexShrink: 0 }}>
          {storeTypeBadge.label}
        </Tag>
        {taxRate > 0 && (
          <Tag color="cyan" style={{ marginInlineEnd: 0, paddingInline: 6, flexShrink: 0 }}>
            GST/Tax {taxRate}%
          </Tag>
        )}
        {offlineCount > 0 && (
          <Tag
            icon={<WifiOutlined />}
            color="gold"
            style={{ cursor: 'pointer', marginInlineEnd: 0, paddingInline: 6, flexShrink: 0 }}
            onClick={() => {
              setOfflineQueue(posOffline.list());
              setOfflineModalOpen(true);
            }}
          >
            {offlineCount} queued
          </Tag>
        )}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          flexWrap: isDesktop ? 'nowrap' : 'wrap',
          marginRight: isDesktop ? 'auto' : undefined,
          flexShrink: 0,
        }}
      >
        <Segmented
          className="pos-order-type-segmented"
          value={orderType}
          onChange={(value) => setOrderType(value as 'dine_in' | 'takeaway' | 'delivery')}
          options={[
            { label: 'Dine-in', value: 'dine_in' },
            { label: 'Takeaway', value: 'takeaway' },
            { label: 'Delivery', value: 'delivery' },
          ]}
        />
        {orderType === 'dine_in' && (
          <Button
            icon={<TableOutlined />}
            onClick={() => setTablePickerOpen(true)}
            style={headerButtonStyle}
            title={tableLabel || 'Table'}
          >
            <span
              style={{
                maxWidth: isDesktop ? 85 : undefined,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {tableLabel || 'Table'}
            </span>
          </Button>
        )}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          flexWrap: isDesktop ? 'nowrap' : 'wrap',
          marginLeft: media === 'tablet' ? 'auto' : undefined,
          flexShrink: 0,
        }}
      >
        <Tooltip title="Held orders">
          <Button icon={<PauseCircleOutlined />} onClick={openHeldOrders} style={headerButtonStyle}>
            <span>Held</span>
            {heldOrders.length > 0 && (
              <span
                style={{
                  background: '#165DFF',
                  color: '#fff',
                  borderRadius: 999,
                  padding: '0 6px',
                  fontSize: 11,
                  lineHeight: '18px',
                  fontWeight: 700,
                }}
              >
                {heldOrders.length}
              </span>
            )}
          </Button>
        </Tooltip>
        <Tooltip title="Previous orders">
          <Button icon={<ReloadOutlined />} onClick={openPreviousOrders} style={headerButtonStyle}>
            <span>Previous</span>
            {historyOrders.length > 0 && (
              <span
                style={{
                  background: '#ff4d4f',
                  color: '#fff',
                  borderRadius: 999,
                  padding: '0 6px',
                  fontSize: 11,
                  lineHeight: '18px',
                  fontWeight: 700,
                }}
              >
                {historyOrders.length}
              </span>
            )}
          </Button>
        </Tooltip>
        <Tooltip title={openShift ? 'Cash counter & shift (Open)' : 'Cash counter & shift (No active shift)'}>
          <Button icon={<ClockCircleOutlined />} onClick={openShiftDrawer} style={headerButtonStyle}>
            <span>Shift</span>
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: openShift ? '#52c41a' : '#ff4d4f',
                display: 'inline-block',
              }}
            />
          </Button>
        </Tooltip>
        <Tooltip title="POS Settings">
          <Button
            icon={<SettingOutlined />}
            onClick={() => setSettingsOpen(true)}
            style={{ ...headerButtonStyle, width: 30, paddingInline: 0, justifyContent: 'center' }}
          />
        </Tooltip>
        <Tooltip title="Refresh menu & stock">
          <Button
            type="text"
            style={{
              color: '#fff',
              width: 28,
              height: 30,
              paddingInline: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            icon={<ReloadOutlined />}
            onClick={fetchData}
          />
        </Tooltip>
      </div>
    </div>
  );

  let body: React.ReactNode = null;

  if (media === 'desktop') {
    body = (
      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
        <div style={{ flex: 1, minWidth: 0, minHeight: 0, background: '#f5f7fb', display: 'flex', flexDirection: 'column' }}>
          <CatalogPane
            menu={menu}
            activeCategory={activeCategory}
            onChangeCategory={setActiveCategory}
            search={search}
            onChangeSearch={setSearch}
            currency={currency}
            cartQtyByProduct={cartQtyByProduct}
            onAdd={handleAddProduct}
            columns={4}
          />
        </div>
        <div
          style={{
            width: 380,
            flexShrink: 0,
            borderLeft: '1px solid #e5e9f2',
            background: '#fff',
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <Tabs
            activeKey={rightPanelTab}
            onChange={(key) => {
              setRightPanelTab(key as 'current' | 'history');
              if (key === 'history') loadHistoryOrders();
            }}
            tabBarStyle={{ margin: 0, padding: '0 16px', flexShrink: 0 }}
            items={[
              { key: 'current', label: 'Current Order' },
              {
                key: 'history',
                label: (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span>Order History</span>
                    {historyOrders.length + heldOrders.length > 0 && (
                      <Tag
                        color="red"
                        style={{
                          margin: 0,
                          borderRadius: 999,
                          padding: '0 6px',
                          fontSize: 11,
                          lineHeight: '18px',
                        }}
                      >
                        {historyOrders.length + heldOrders.length}
                      </Tag>
                    )}
                  </span>
                ),
              },
            ]}
          />
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              overflow: rightPanelTab === 'history' ? 'auto' : 'hidden',
              padding: rightPanelTab === 'history' ? '8px 16px 16px' : 0,
            }}
          >
            {rightPanelTab === 'current' ? (
              <CartPanel {...cartProps} />
            ) : (
              <OrderHistoryPanel
                orders={historyOrders}
                heldOrders={heldOrders}
                currency={currency}
                onResume={resumeOrder}
                onView={handleViewOrder}
                onCancel={cancelHeld}
              />
            )}
          </div>
        </div>
      </div>
    );
  } else if (media === 'tablet') {
    body = (
      <div style={{ flex: 1, minHeight: 0, background: '#f5f7fb', paddingBottom: 88, overflow: 'auto' }}>
          <CatalogPane
            menu={menu}
            activeCategory={activeCategory}
            onChangeCategory={setActiveCategory}
            search={search}
            onChangeSearch={setSearch}
            currency={currency}
            cartQtyByProduct={cartQtyByProduct}
            onAdd={handleAddProduct}
            columns={3}
          />
          <div style={{ position: 'fixed', right: 20, bottom: 24, zIndex: 20 }}>
            <Button
              type="primary"
              size="large"
              icon={<ShopOutlined />}
              onClick={() => setTabletCartOpen(true)}
              style={{ height: 56, borderRadius: 28, paddingInline: 22, boxShadow: '0 8px 24px rgba(22,93,255,.35)' }}
            >
              {cartCount(cart)} items · {formatMoney(totals.total, currency)}
            </Button>
          </div>
        </div>
    );
  } else {
    body = (
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: '#f5f7fb' }}>
        <Steps
          size="small"
          current={receiptOpen ? 3 : mobileStep === 0 ? 0 : 1}
          onChange={(step) => {
            if (step === 0) setMobileStep(0);
            else if (step === 1 && cart.length > 0) setMobileStep(1);
          }}
          items={[{ title: 'Menu' }, { title: 'Cart' }, { title: 'Pay' }, { title: 'Done' }]}
          style={{ padding: '10px 12px', background: '#fff' }}
        />
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          {mobileStep === 0 ? (
            <CatalogPane
              menu={menu}
              activeCategory={activeCategory}
              onChangeCategory={setActiveCategory}
              search={search}
              onChangeSearch={setSearch}
              currency={currency}
              cartQtyByProduct={cartQtyByProduct}
              onAdd={handleAddProduct}
              columns={2}
              compact
            />
          ) : (
            <CartPanel {...cartProps} compact />
          )}
        </div>
        <div
          style={{
            position: 'sticky',
            bottom: 0,
            background: '#fff',
            borderTop: '1px solid #e5e9f2',
            padding: '10px 12px',
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ flex: 1, minWidth: 100 }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {cartCount(cart)} items
            </Text>
            <div style={{ fontWeight: 700, fontSize: 17 }}>{formatMoney(totals.total, currency)}</div>
          </div>
          {mobileStep === 0 ? (
            <Button type="primary" size="large" disabled={cart.length === 0} onClick={() => setMobileStep(1)}>
              View order →
            </Button>
          ) : (
            <Space size={8}>
              <Button size="large" onClick={() => setMobileStep(0)}>
                ← Menu
              </Button>
              <Button type="primary" size="large" disabled={cart.length === 0} onClick={() => setCheckoutOpen(true)}>
                Pay {formatMoney(totals.total, currency)}
              </Button>
            </Space>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {header}
      {body}

      <ModifierModal
        product={modifierProduct}
        currency={currency}
        open={Boolean(modifierProduct)}
        maxQuantity={
          modifierProduct
            ? (() => {
                const maxTotal = maxOrderableQuantity(hydrateProduct(modifierProduct));
                if (!Number.isFinite(maxTotal)) return undefined;
                const usedElsewhere = cartQuantityForProduct(cart, modifierProduct._id, editingItem?.key);
                return Math.max(0, maxTotal - usedElsewhere);
              })()
            : undefined
        }
        initial={
          editingItem
            ? { quantity: editingItem.quantity, modifiers: editingItem.modifiers, note: editingItem.note }
            : null
        }
        onCancel={() => {
          setModifierProduct(null);
          setEditingItem(null);
        }}
        onConfirm={handleModifierConfirm}
      />

      <CheckoutDrawer
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        media={media}
        currency={currency}
        cart={cart}
        totals={totals}
        orderType={orderType}
        onChangeOrderType={setOrderType}
        tables={tables}
        tableId={tableId}
        onChangeTable={setTableId}
        enableTips={enableTips}
        requireCustomer={requireCustomer}
        tip={tip}
        onChangeTip={setTip}
        tipPercentages={pos.config?.tipPercentages}
        discount={discount}
        onChangeDiscount={setDiscount}
        customerName={customerName}
        onChangeCustomerName={setCustomerName}
        customerPhone={customerPhone}
        onChangeCustomerPhone={setCustomerPhone}
        customerId={customerId}
        customerType={customerType}
        onSelectClient={handleSelectClient}
        onQuickClientCreated={handleQuickClientCreated}
        notes={notes}
        onChangeNotes={setNotes}
        loyalty={loyalty}
        redeemReward={redeemReward}
        rewardDiscountPreview={rewardDiscountPreview}
        onToggleRedeemReward={setRedeemReward}
        onLookupLoyalty={lookupLoyalty}
        onClearLoyalty={() => {
          setLoyalty(null);
          setRedeemReward(false);
        }}
        onConfirm={handleConfirmSale}
        processing={processing}
      />

      <ReceiptModal
        open={receiptOpen}
        result={receipt}
        currency={currency}
        posName={pos.name}
        receiptFooter={pos.config?.receiptFooter}
        printReceipt={pos.config?.printReceipt ?? true}
        companySettings={companySettings}
        onClose={() => setReceiptOpen(false)}
        onNewOrder={handleNewOrder}
      />

      <TablePicker
        open={tablePickerOpen}
        tables={tables}
        onClose={() => setTablePickerOpen(false)}
        onSelect={(table) => {
          setTableId(table._id);
          setOrderType('dine_in');
          setTablePickerOpen(false);
          const currentOrderRef =
            typeof table.currentOrder === 'string' ? table.currentOrder : table.currentOrder?._id;
          if (id && currentOrderRef) {
            posApi
              .readOrder(id, currentOrderRef)
              .then((order) => {
                if (order && !['completed', 'cancelled'].includes(order.status)) {
                  resumeOrder(order);
                }
              })
              .catch(() => {
                notification.info({ message: `Selected ${table.name}` });
              });
          }
        }}
      />

      <ShiftDrawer
        open={shiftOpen}
        onClose={() => setShiftOpen(false)}
        shift={openShift}
        live={shiftReport}
        history={shiftHistory}
        currency={currency}
        processing={processing}
        onOpenShift={doOpenShift}
        onCloseShift={doCloseShift}
      />

      <PosSettingsDrawer
        open={settingsOpen}
        pos={pos}
        crmDefaults={crmDefaults}
        onClose={() => setSettingsOpen(false)}
        onSaved={(updated) => {
          setPos(updated);
          fetchData();
        }}
      />

      <Modal
        title="Offline Sales Queue"
        open={offlineModalOpen}
        onCancel={() => setOfflineModalOpen(false)}
        width={560}
        footer={
          <Space>
            <Button onClick={() => setOfflineModalOpen(false)}>Close</Button>
            <Button
              type="primary"
              disabled={offlineQueue.length === 0}
              onClick={async () => {
                const res = await posOffline.flush(true);
                setOfflineCount(res.remaining);
                setOfflineQueue(posOffline.list());
                if (res.synced > 0) {
                  notification.success({ message: `Synced ${res.synced} queued sale(s)` });
                  fetchData();
                }
                if (res.failed > 0) {
                  notification.warning({ message: `${res.failed} sale(s) failed server validation` });
                }
              }}
            >
              Retry All Now
            </Button>
          </Space>
        }
      >
        {offlineQueue.length === 0 ? (
          <Empty description="No pending offline sales" />
        ) : (
          <List
            dataSource={offlineQueue}
            renderItem={(entry) => (
              <List.Item
                actions={[
                  <Button
                    key="remove"
                    type="text"
                    danger
                    size="small"
                    onClick={() => {
                      const next = posOffline.remove(entry.id);
                      setOfflineQueue(next);
                      setOfflineCount(next.length);
                    }}
                  >
                    Discard
                  </Button>,
                ]}
              >
                <List.Item.Meta
                  title={
                    <Space>
                      <Text strong>{entry.payload.customerName || 'Guest'}</Text>
                      <Tag color={entry.failed ? 'red' : 'gold'}>
                        {entry.failed ? 'Needs review' : 'Queued'}
                      </Tag>
                    </Space>
                  }
                  description={
                    <div>
                      <div>{formatPosDateTime(entry.createdAt)} · {(entry.payload.items || []).length} item(s)</div>
                      {entry.lastError && <Text type="danger">{entry.lastError}</Text>}
                    </div>
                  }
                />
              </List.Item>
            )}
          />
        )}
      </Modal>

      <PreviousOrdersDrawer
        open={previousOpen}
        activeKey={previousActiveKey}
        orders={previousOrders}
        currency={currency}
        onClose={() => setPreviousOpen(false)}
        onChangeTab={(key) => setPreviousActiveKey(key as 'open' | 'history')}
        onView={handleViewOrder}
        onEdit={handleEditPreviousOrder}
        onCancel={handleCancelPreviousOrder}
        onResume={resumeOrder}
      />

      <OrderDetailModal
        open={viewOpen}
        order={viewOrder}
        currency={currency}
        onClose={() => setViewOpen(false)}
        onEdit={handleEditPreviousOrder}
        onCancel={handleCancelPreviousOrder}
      />

      <Drawer
        title="Current order"
        placement="right"
        open={tabletCartOpen}
        onClose={() => setTabletCartOpen(false)}
        width={media === 'mobile' ? '100%' : 420}
        styles={{ body: { padding: 0 }, wrapper: { maxWidth: '100vw' } }}
      >
        <div style={{ height: 'calc(100vh - 110px)' }}>
          <CartPanel {...cartProps} />
        </div>
      </Drawer>
    </div>
  );
};

export default POS;

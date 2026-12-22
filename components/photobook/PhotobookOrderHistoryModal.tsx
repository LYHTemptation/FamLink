import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  Alert,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { X, Package, Truck, Copy, RefreshCw, CreditCard } from 'lucide-react-native';
import { PhotobookOrderSummary } from '../../services/photobookService';
import { getVolumeSequenceNumber } from './photobookConstants';
import { MODAL_SHEET_MAX_WIDTH } from '../../theme';

export const FAMLINK_BANK_ACCOUNT = '3333-28-5683901';
export const FAMLINK_BANK_LABEL = '카카오뱅크 3333-28-5683901 (예금주: FamLink)';

const STATUS_META: Record<string, { label: string; bg: string; color: string }> = {
  pending_payment: { label: '입금 대기', bg: '#FFF7ED', color: '#C2410C' },
  pending: { label: '주문 접수', bg: '#EFF6FF', color: '#1D4ED8' },
  printing: { label: '인쇄 제작중', bg: '#F3E8FF', color: '#7C3AED' },
  shipped: { label: '배송 중', bg: '#ECFDF5', color: '#047857' },
  delivered: { label: '배송 완료', bg: '#F0FDF4', color: '#15803D' },
  cancelled: { label: '주문 취소', bg: '#FEF2F2', color: '#B91C1C' },
};

export interface PhotobookOrderHistoryModalProps {
  visible: boolean;
  loading: boolean;
  orders: PhotobookOrderSummary[];
  onClose: () => void;
  onRefresh: () => void;
}

export default function PhotobookOrderHistoryModal({
  visible,
  loading,
  orders,
  onClose,
  onRefresh,
}: PhotobookOrderHistoryModalProps) {
  const handleCopyText = async (text: string, label: string) => {
    try {
      await Clipboard.setStringAsync(text);
      Alert.alert('복사 완료', `${label}가 클립보드에 복사되었습니다.\n(${text})`);
    } catch (_) {
      Alert.alert('안내', `${label}: ${text}`);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>포토북 주문 · 배송 조회</Text>
              <Text style={styles.subtitle}>접수된 실물 양장본 주문과 배송 상태를 확인하세요.</Text>
            </View>
            <TouchableOpacity onPress={onRefresh} style={styles.iconBtn} activeOpacity={0.75}>
              <RefreshCw size={16} color="#78716C" />
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose} style={styles.iconBtn} activeOpacity={0.75}>
              <X size={20} color="#1C1917" />
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="small" color="#FF6B47" />
              <Text style={styles.emptySub}>주문 내역을 불러오는 중입니다...</Text>
            </View>
          ) : orders.length === 0 ? (
            <View style={styles.centerBox}>
              <Package size={32} color="#D6D3D1" />
              <Text style={styles.emptyTitle}>아직 주문한 포토북이 없어요</Text>
              <Text style={styles.emptySub}>
                가족의 추억을 채운 뒤 실물 양장본을 주문하면 여기에서 진행 상태를 확인할 수 있습니다.
              </Text>
            </View>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 24 }}
            >
              {orders.map((order) => {
                const statusInfo = STATUS_META[order.status] || {
                  label: order.status || '처리 중',
                  bg: '#F5F5F4',
                  color: '#57534E',
                };
                const volNum = getVolumeSequenceNumber(order.volume_id || 'vol-1');
                const dateLabel = order.created_at
                  ? order.created_at.slice(0, 10).replace(/-/g, '.')
                  : '';

                return (
                  <View key={order.id} style={styles.orderCard}>
                    <View style={styles.orderTopRow}>
                      <View style={styles.volBadge}>
                        <Text style={styles.volBadgeText}>제{volNum}권</Text>
                      </View>
                      <Text style={styles.orderDate}>{dateLabel}</Text>
                      <View style={[styles.statusBadge, { backgroundColor: statusInfo.bg }]}>
                        <Text style={[styles.statusBadgeText, { color: statusInfo.color }]}>
                          {statusInfo.label}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.bookTitle} numberOfLines={1}>
                      {order.book_title}
                    </Text>
                    <Text style={styles.metaText}>
                      주문번호: {order.order_number}
                    </Text>
                    <Text style={styles.metaText}>
                      수령인: {order.recipient_name} · {order.shipping_address}
                    </Text>
                    {Number(order.points_deducted || 0) > 0 && (
                      <Text style={styles.pointsText}>
                        가족 포인트 사용: -{Number(order.points_deducted).toLocaleString()} P
                      </Text>
                    )}

                    {/* 입금 대기 상태일 때 계좌번호 원터치 복사 */}
                    {order.status === 'pending_payment' && (
                      <View style={styles.bankBox}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
                            <CreditCard size={12} color="#C2410C" style={{ marginRight: 4 }} />
                            <Text style={styles.bankTitle}>입금 계좌 안내</Text>
                          </View>
                          <Text style={styles.bankAccountText}>{FAMLINK_BANK_LABEL}</Text>
                        </View>
                        <TouchableOpacity
                          style={styles.copyBtn}
                          onPress={() => handleCopyText(FAMLINK_BANK_ACCOUNT, '입금 계좌번호')}
                          activeOpacity={0.8}
                        >
                          <Copy size={12} color="#C2410C" style={{ marginRight: 3 }} />
                          <Text style={styles.copyBtnText}>계좌 복사</Text>
                        </TouchableOpacity>
                      </View>
                    )}

                    {/* 운송장 번호가 등록된 경우 택배사 + 원터치 복사 */}
                    {order.tracking_number ? (
                      <View style={styles.trackingBox}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
                            <Truck size={12} color="#047857" style={{ marginRight: 4 }} />
                            <Text style={styles.trackingTitle}>
                              {order.courier || '택배 배송'}
                            </Text>
                          </View>
                          <Text style={styles.trackingNum}>{order.tracking_number}</Text>
                        </View>
                        <TouchableOpacity
                          style={[styles.copyBtn, { borderColor: '#A7F3D0', backgroundColor: '#ECFDF5' }]}
                          onPress={() => handleCopyText(order.tracking_number || '', '운송장 번호')}
                          activeOpacity={0.8}
                        >
                          <Copy size={12} color="#047857" style={{ marginRight: 3 }} />
                          <Text style={[styles.copyBtnText, { color: '#047857' }]}>송장 복사</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(28, 25, 23, 0.5)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    maxWidth: MODAL_SHEET_MAX_WIDTH,
    alignSelf: 'center',
    backgroundColor: '#FAF8F3',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1C1917',
  },
  subtitle: {
    fontSize: 12,
    color: '#78716C',
    marginTop: 2,
  },
  iconBtn: {
    padding: 6,
    marginLeft: 4,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1C1917',
    marginTop: 12,
  },
  emptySub: {
    fontSize: 12,
    color: '#78716C',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  orderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#F5F0E8',
  },
  orderTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  volBadge: {
    backgroundColor: '#1C1917',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    marginRight: 8,
  },
  volBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FAF8F3',
  },
  orderDate: {
    fontSize: 11,
    color: '#A8A29E',
    fontWeight: '600',
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  bookTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1C1917',
    marginBottom: 4,
  },
  metaText: {
    fontSize: 11.5,
    color: '#78716C',
    lineHeight: 16,
  },
  pointsText: {
    fontSize: 11.5,
    color: '#FF6B47',
    fontWeight: '700',
    marginTop: 4,
  },
  bankBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bankTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#C2410C',
  },
  bankAccountText: {
    fontSize: 11,
    color: '#9A3412',
    fontWeight: '600',
  },
  trackingBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  trackingTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#047857',
  },
  trackingNum: {
    fontSize: 12,
    color: '#065F46',
    fontWeight: '700',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FDBA74',
    backgroundColor: '#FFFFFF',
  },
  copyBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#C2410C',
  },
});

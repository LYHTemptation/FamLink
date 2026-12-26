import React, { useState } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  Modal,
  ScrollView,
  Linking,
  Alert,
  Platform,
  StyleSheet,
} from 'react-native';
import { X, Download, ZoomIn, ZoomOut } from 'lucide-react-native';

export interface ViewerImageState {
  uri: string;
  senderName?: string;
  timestamp?: string;
}

export interface FeedImageViewerModalProps {
  viewerImage: ViewerImageState | null;
  onCloseViewer: () => void;
  insetsTop: number;
  insetsBottom: number;
}

export default function FeedImageViewerModal({
  viewerImage,
  onCloseViewer,
  insetsTop,
  insetsBottom,
}: FeedImageViewerModalProps): React.ReactElement {
  const [isZoomed, setIsZoomed] = useState(false);

  const handleCloseViewer = () => {
    setIsZoomed(false);
    onCloseViewer();
  };

  const handleDownloadOrOpenImage = (uri: string) => {
    if (!uri) return;
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      try {
        const a = document.createElement('a');
        a.href = uri;
        a.target = '_blank';
        a.download = `famlink_photo_${Date.now()}.jpg`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return;
      } catch (_) {}
    }
    Linking.openURL(uri).catch(() => {
      Alert.alert(
        '사진 저장 안내',
        '사진을 길게 눌러 기기에 저장하거나 외부 브라우저에서 열 수 있습니다.'
      );
    });
  };

  return (
    <Modal
      visible={Boolean(viewerImage)}
      transparent={true}
      animationType="fade"
      onRequestClose={handleCloseViewer}
    >
      <View style={styles.imageViewerOverlay}>
        <View
          style={[
            styles.imageViewerTopBar,
            { paddingTop: Math.max(16, insetsTop + 8) },
          ]}
        >
          <View style={styles.imageViewerMetaCol}>
            <Text style={styles.imageViewerSenderText}>
              {viewerImage?.senderName || '가족 사진'}
            </Text>
            {Boolean(viewerImage?.timestamp) && (
              <Text style={styles.imageViewerTimeText}>
                {viewerImage?.timestamp}
              </Text>
            )}
          </View>

          <View style={styles.imageViewerActionsRow}>
            <TouchableOpacity
              style={styles.imageViewerIconBtn}
              onPress={() => setIsZoomed((prev) => !prev)}
            >
              {isZoomed ? (
                <ZoomOut size={20} color="#FFFFFF" />
              ) : (
                <ZoomIn size={20} color="#FFFFFF" />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.imageViewerIconBtn}
              onPress={() =>
                viewerImage?.uri && handleDownloadOrOpenImage(viewerImage.uri)
              }
            >
              <Download size={20} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.imageViewerIconBtn}
              onPress={handleCloseViewer}
            >
              <X size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.imageViewerScrollContent}
          horizontal={isZoomed}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
        >
          <TouchableOpacity
            activeOpacity={0.95}
            onPress={() => setIsZoomed((prev) => !prev)}
            style={styles.imageViewerTouchArea}
          >
            {viewerImage?.uri ? (
              <Image
                source={{ uri: viewerImage.uri }}
                style={
                  isZoomed ? styles.imageViewerImgZoomed : styles.imageViewerImgFit
                }
                resizeMode="contain"
              />
            ) : null}
          </TouchableOpacity>
        </ScrollView>

        <View
          style={[
            styles.imageViewerBottomBar,
            { paddingBottom: Math.max(20, insetsBottom + 10) },
          ]}
        >
          <Text style={styles.imageViewerHintText}>
            사진을 탭하면 {isZoomed ? '화면에 맞춤' : '2배 확대'}됩니다
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  imageViewerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(12, 10, 9, 0.96)',
    justifyContent: 'space-between',
  },
  imageViewerTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 12,
  },
  imageViewerMetaCol: {
    flex: 1,
  },
  imageViewerSenderText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  imageViewerTimeText: {
    color: '#A8A29E',
    fontSize: 11.5,
    marginTop: 2,
  },
  imageViewerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  imageViewerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageViewerScrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageViewerTouchArea: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  imageViewerImgFit: {
    width: 340,
    height: 440,
    maxWidth: '100%',
  },
  imageViewerImgZoomed: {
    width: 660,
    height: 660,
  },
  imageViewerBottomBar: {
    alignItems: 'center',
    paddingTop: 10,
  },
  imageViewerHintText: {
    color: '#A8A29E',
    fontSize: 12,
    fontWeight: '600',
  },
});

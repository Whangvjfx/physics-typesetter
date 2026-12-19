import Capacitor
import Photos
import UIKit

@objc(PhotoSaverPlugin)
public final class PhotoSaverPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PhotoSaverPlugin"
    public let jsName = "PhotoSaver"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "savePhoto", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise)
    ]

    @objc public func savePhoto(_ call: CAPPluginCall) {
        let prefix = "data:image/jpeg;base64,"
        guard let url = call.getString("data"), url.hasPrefix(prefix),
              let jpeg = Data(base64Encoded: String(url.dropFirst(prefix.count))),
              jpeg.starts(with: [0xff, 0xd8]),
              let page = call.getInt("page"), page > 0 else {
            call.reject("图片数据无效，请重新生成。", "INVALID_IMAGE")
            return
        }

        let save: (PHAuthorizationStatus) -> Void = { status in
            switch status {
            case .authorized, .limited:
                // Keep the original JPEG. Resolve only after Photos commits this page.
                PHPhotoLibrary.shared().performChanges({
                    let asset = PHAssetCreationRequest.forAsset()
                    let options = PHAssetResourceCreationOptions()
                    options.originalFilename = String(format: "Physics-%03d.jpg", page)
                    asset.addResource(with: .photo, data: jpeg, options: options)
                }) { success, error in
                    if success {
                        call.resolve(["success": true])
                    } else {
                        call.reject(error?.localizedDescription ?? "照片写入失败，请重试。", "SAVE_FAILED", error)
                    }
                }
            case .denied:
                call.reject("请在设置中允许本应用添加照片，再回来继续保存。", "PHOTO_DENIED")
            case .restricted:
                call.reject("设备限制了添加照片的权限。", "PHOTO_RESTRICTED")
            default:
                call.reject("未取得添加照片的权限，请重试。", "PHOTO_NOT_AUTHORIZED")
            }
        }

        let status = PHPhotoLibrary.authorizationStatus(for: .addOnly)
        if status == .notDetermined {
            DispatchQueue.main.async {
                PHPhotoLibrary.requestAuthorization(for: .addOnly, handler: save)
            }
        } else {
            save(status)
        }
    }

    @objc public func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                call.reject("请手动打开系统设置。")
                return
            }
            UIApplication.shared.open(url, options: [:]) { opened in
                if opened {
                    call.resolve()
                } else {
                    call.reject("请手动打开系统设置。")
                }
            }
        }
    }
}

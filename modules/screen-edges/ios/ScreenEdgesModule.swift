import ExpoModulesCore
import UIKit

// While it's on, the first swipe up from the bottom edge only wakes the home indicator; the second one
// leaves the app. iOS asks the view controller on top which edges to guard. That may be the app's own
// or a <Modal>'s, and React Native has no setting for either, so every view controller answers here.
public class ScreenEdgesModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ScreenEdges")

    Function("setDoubleSwipe") { (on: Bool) in
      DispatchQueue.main.async {
        ScreenEdges.guardBottom(on)
      }
    }
  }
}

enum ScreenEdges {
  static var guarded: UIRectEdge = []

  private static let install: Void = {
    let type = UIViewController.self
    guard
      let original = class_getInstanceMethod(type, #selector(getter: UIViewController.preferredScreenEdgesDeferringSystemGestures)),
      let ours = class_getInstanceMethod(type, #selector(UIViewController.screenEdges_preferred))
    else { return }
    method_exchangeImplementations(original, ours)
  }()

  static func guardBottom(_ on: Bool) {
    _ = install
    guarded = on ? .bottom : []
    for scene in UIApplication.shared.connectedScenes {
      for window in (scene as? UIWindowScene)?.windows ?? [] {
        var controller = window.rootViewController
        while let current = controller {
          current.setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
          controller = current.presentedViewController
        }
      }
    }
  }
}

extension UIViewController {
  // Swapped with preferredScreenEdgesDeferringSystemGestures, so this calls the original.
  @objc func screenEdges_preferred() -> UIRectEdge {
    screenEdges_preferred().union(ScreenEdges.guarded)
  }
}

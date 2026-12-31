Pod::Spec.new do |s|
  s.name           = 'ScreenEdges'
  s.version        = '1.0.0'
  s.summary        = 'Makes leaving the app take two swipes from the bottom of the screen'
  s.author         = 'yugioh'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end

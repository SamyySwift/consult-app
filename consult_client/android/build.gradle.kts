allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)
}
// A few plugins declare a compileSdk that doesn't satisfy what their own
// dependencies demand, and the AAR metadata check fails the build over it.
// Pinned per plugin rather than raised across the board, because the newest
// SDK breaks some of them.
//
// Registered before the evaluationDependsOn below, which evaluates the
// subprojects eagerly.
val pluginCompileSdk = mapOf(
    // Needs 36, which flutter_plugin_android_lifecycle demands of its dependents.
    "file_picker" to 36,
    // Needs at least 34 for androidx.fragment, but does not compile against 35
    // or newer: its signature helper predates the nullability annotations there.
    "smart_auth" to 34,
)

subprojects {
    pluginCompileSdk[project.name]?.let { sdk ->
        afterEvaluate {
            extensions.findByName("android")?.withGroovyBuilder {
                setProperty("compileSdkVersion", sdk)
            }
        }
    }
}

subprojects {
    project.evaluationDependsOn(":app")
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}

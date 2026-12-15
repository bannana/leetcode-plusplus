// Copyright (c) jdneo. All rights reserved.
// Copyright (c) 2026 bannana (Leetcode++ Contributors).
// Licensed under the MIT license.

import * as vscode from "vscode";
import { codeLensController } from "./codelens/CodeLensController";
import * as cache from "./commands/cache";
import { openFilterSettings } from "./commands/filter";
import { switchDefaultLanguage } from "./commands/language";
import * as plugin from "./commands/plugin";
import * as session from "./commands/session";
import * as show from "./commands/show";
import * as star from "./commands/star";
import * as studyPlanCmd from "./commands/studyPlan";
import * as submit from "./commands/submit";
import * as test from "./commands/test";
import { explorerNodeManager } from "./explorer/explorerNodeManager";
import { LeetCodeNode } from "./explorer/LeetCodeNode";
import { leetCodeTreeDataProvider } from "./explorer/LeetCodeTreeDataProvider";
import { leetCodeTreeItemDecorationProvider } from "./explorer/LeetCodeTreeItemDecorationProvider";
import { globalState } from "./globalState";
import { leetCodeChannel } from "./leetCodeChannel";
import { leetCodeManager } from "./leetCodeManager";
import { leetCodeApiClient } from "./services/leetCodeApiClient";
import { problemMetaService } from "./services/problemMetaService";
import { ratingService } from "./services/ratingService";
import { studyPlanService } from "./services/studyPlanService";
import { IProblem } from "./shared";
import { leetCodeStatusBarController } from "./statusbar/leetCodeStatusBarController";
import { DialogType, promptForOpenOutputChannel } from "./utils/uiUtils";
import { leetCodePreviewProvider } from "./webview/leetCodePreviewProvider";
import { leetCodeSolutionProvider } from "./webview/leetCodeSolutionProvider";
import { leetCodeStudyPlanIntroProvider } from "./webview/leetCodeStudyPlanIntroProvider";
import { leetCodeSubmissionProvider } from "./webview/leetCodeSubmissionProvider";
import { markdownEngine } from "./webview/markdownEngine";

export async function activate(context: vscode.ExtensionContext): Promise<void> {
    try {
        markdownEngine.setExtensionRoot(context.extensionPath);
        leetCodeTreeDataProvider.initialize(context);
        leetCodeApiClient.initialize(context);
        await globalState.initialize(context);

        await Promise.all([
            ratingService.initialize(context),
            problemMetaService.initialize(context),
            studyPlanService.initialize(context),
        ]);

        leetCodeManager.on("statusChanged", () => {
            leetCodeStatusBarController.updateStatusBar(leetCodeManager.getStatus(), leetCodeManager.getUser());
            leetCodeTreeDataProvider.refresh();
        });

        const treeView: vscode.TreeView<LeetCodeNode> = vscode.window.createTreeView("leetCodePPExplorer", {
            treeDataProvider: leetCodeTreeDataProvider,
            showCollapseAll: true,
        });
        leetCodeTreeDataProvider.setTreeView(treeView);

        const configListener: vscode.Disposable = vscode.workspace.onDidChangeConfiguration((e: vscode.ConfigurationChangeEvent) => {
            if (
                e.affectsConfiguration("leetcodepp.hideSolved") ||
                e.affectsConfiguration("leetcodepp.showPremiumProblems") ||
                e.affectsConfiguration("leetcodepp.ratingRange") ||
                e.affectsConfiguration("leetcodepp.showRating")
            ) {
                leetCodeTreeDataProvider.refresh();
            }
        });

        context.subscriptions.push(
            leetCodeStatusBarController,
            leetCodeChannel,
            leetCodePreviewProvider,
            leetCodeSubmissionProvider,
            leetCodeSolutionProvider,
            leetCodeStudyPlanIntroProvider,
            markdownEngine,
            codeLensController,
            explorerNodeManager,
            leetCodeTreeItemDecorationProvider,
            treeView,
            configListener,
            vscode.window.registerFileDecorationProvider(leetCodeTreeItemDecorationProvider),
            vscode.commands.registerCommand("leetcodepp.deleteCache", () => cache.deleteCache()),
            vscode.commands.registerCommand("leetcodepp.toggleLeetCodeCn", () => plugin.switchEndpoint()),
            vscode.commands.registerCommand("leetcodepp.signin", () => leetCodeManager.signIn()),
            vscode.commands.registerCommand("leetcodepp.signout", () => leetCodeManager.signOut()),
            vscode.commands.registerCommand("leetcodepp.manageSessions", () => session.manageSessions()),
            vscode.commands.registerCommand("leetcodepp.previewProblem", (node: LeetCodeNode | IProblem | vscode.Uri) =>
                show.previewProblem(node)
            ),
            vscode.commands.registerCommand("leetcodepp.showProblem", (node: LeetCodeNode | IProblem) =>
                show.showProblem(node)
            ),
            vscode.commands.registerCommand("leetcodepp.resetProblemCode", (uri?: vscode.Uri) =>
                show.resetProblemCode(uri)
            ),
            vscode.commands.registerCommand("leetcodepp.pickOne", () => show.pickOne()),
            vscode.commands.registerCommand("leetcodepp.searchProblem", () => show.searchProblem()),
            vscode.commands.registerCommand("leetcodepp.showSolution", (input?: LeetCodeNode | IProblem | vscode.Uri) =>
                show.showSolution(input)
            ),
            vscode.commands.registerCommand("leetcodepp.refreshExplorer", () => leetCodeTreeDataProvider.refresh()),
            vscode.commands.registerCommand("leetcodepp.testSolution", (uri?: vscode.Uri) => test.testSolution(uri)),
            vscode.commands.registerCommand("leetcodepp.submitSolution", (uri?: vscode.Uri) => submit.submitSolution(uri)),
            vscode.commands.registerCommand("leetcodepp.switchDefaultLanguage", () => switchDefaultLanguage()),
            vscode.commands.registerCommand("leetcodepp.addFavorite", (node: LeetCodeNode) => star.addFavorite(node)),
            vscode.commands.registerCommand("leetcodepp.removeFavorite", (node: LeetCodeNode) => star.removeFavorite(node)),
            vscode.commands.registerCommand("leetcodepp.problems.sort", () => plugin.switchSortingStrategy()),
            vscode.commands.registerCommand("leetcodepp.openFilterSettings", () => openFilterSettings()),
            vscode.commands.registerCommand("leetcodepp.refreshStudyPlansAndRatings", () =>
                studyPlanCmd.refreshStudyPlansAndRatings()
            ),
            vscode.commands.registerCommand("leetcodepp.addDiscussStudyPlan", () =>
                studyPlanCmd.addDiscussStudyPlan()
            ),
            vscode.commands.registerCommand("leetcodepp.importLocalStudyPlan", () =>
                studyPlanCmd.importLocalStudyPlan()
            ),
            vscode.commands.registerCommand("leetcodepp.exportStudyPlanCache", () =>
                studyPlanCmd.exportStudyPlanCache()
            ),
            vscode.commands.registerCommand("leetcodepp.exportStudyPlan", (node?: LeetCodeNode) =>
                studyPlanCmd.exportStudyPlan(node)
            ),
            vscode.commands.registerCommand("leetcodepp.refreshCustomStudyPlan", (node?: LeetCodeNode) =>
                studyPlanCmd.refreshCustomStudyPlan(node)
            ),
            vscode.commands.registerCommand("leetcodepp.removeCustomStudyPlan", (node?: LeetCodeNode) =>
                studyPlanCmd.removeCustomStudyPlan(node)
            ),
            vscode.commands.registerCommand("leetcodepp.showStudyPlanIntro", (payload?: any) =>
                studyPlanCmd.showStudyPlanIntro(payload)
            ),
            vscode.window.registerUriHandler({ handleUri: leetCodeManager.handleUriSignIn })
        );

        await leetCodeManager.getLoginStatus();
    } catch (error: any) {
        leetCodeChannel.appendLine(error?.stack || error?.toString() || String(error));
        promptForOpenOutputChannel(
            "Extension initialization failed. Please open output channel for details.",
            DialogType.error
        );
    }
}

export function deactivate(): void {
    // Do nothing.
}

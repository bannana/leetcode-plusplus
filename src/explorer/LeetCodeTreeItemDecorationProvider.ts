import { URLSearchParams } from "url";
import {
    ConfigurationChangeEvent,
    Disposable,
    Event,
    EventEmitter,
    FileDecoration,
    FileDecorationProvider,
    ProviderResult,
    ThemeColor,
    Uri,
    workspace,
    WorkspaceConfiguration,
} from "vscode";

export class LeetCodeTreeItemDecorationProvider implements FileDecorationProvider, Disposable {
    private readonly DIFFICULTY_BADGE_LABEL: { [key: string]: string } = {
        easy: "E",
        medium: "M",
        hard: "H",
    };

    private readonly ITEM_COLOR: { [key: string]: ThemeColor } = {
        easy: new ThemeColor("charts.green"),
        medium: new ThemeColor("charts.yellow"),
        hard: new ThemeColor("charts.red"),
    };

    private readonly onDidChangeFileDecorationsEmitter: EventEmitter<Uri | Uri[] | undefined> =
        new EventEmitter<Uri | Uri[] | undefined>();
    private readonly configListener: Disposable;

    constructor() {
        this.configListener = workspace.onDidChangeConfiguration((e: ConfigurationChangeEvent) => {
            if (e.affectsConfiguration("leetcodepp.colorizeProblems")) {
                this.onDidChangeFileDecorationsEmitter.fire(undefined);
            }
        });
    }

    public get onDidChangeFileDecorations(): Event<Uri | Uri[] | undefined> {
        return this.onDidChangeFileDecorationsEmitter.event;
    }

    public provideFileDecoration(uri: Uri): ProviderResult<FileDecoration> {
        if (!this.isDifficultyBadgeEnabled()) {
            return;
        }

        if (uri.scheme !== "leetcodepp" || uri.authority !== "problems") {
            return;
        }

        const params: URLSearchParams = new URLSearchParams(uri.query);
        const difficulty: string = (params.get("difficulty") || "").toLowerCase();
        if (!difficulty || !this.DIFFICULTY_BADGE_LABEL[difficulty]) {
            return;
        }
        return {
            badge: this.DIFFICULTY_BADGE_LABEL[difficulty],
            color: this.ITEM_COLOR[difficulty],
        };
    }

    public dispose(): void {
        this.configListener.dispose();
        this.onDidChangeFileDecorationsEmitter.dispose();
    }

    private isDifficultyBadgeEnabled(): boolean {
        const configuration: WorkspaceConfiguration = workspace.getConfiguration();
        return configuration.get<boolean>("leetcodepp.colorizeProblems", true);
    }
}

export const leetCodeTreeItemDecorationProvider: LeetCodeTreeItemDecorationProvider = new LeetCodeTreeItemDecorationProvider();
